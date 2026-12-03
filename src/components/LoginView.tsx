import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Globe,
  GraduationCap,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { AuthSession, CollegeSettings, UserRole } from '../types/college';

interface LoginViewProps {
  settings: CollegeSettings;
  onLoginSuccess: (session: AuthSession) => void;
}

interface AuthStatusResponse {
  adminEnvConfigured: boolean;
  adminClaimed: boolean;
  requiresAdminSetup: boolean;
}

interface BrandingResponse extends Partial<CollegeSettings> {
  source?: 'supabase' | 'memory' | 'default';
}

export function LoginView({ settings, onLoginSuccess }: LoginViewProps) {
  const [roleTab, setRoleTab] = useState<UserRole>('student');
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [branding, setBranding] = useState<BrandingResponse>({});

  // Student form
  const [studentId, setStudentId] = useState('');
  const [studentPhone, setStudentPhone] = useState('');

  // Teacher form
  const [staffId, setStaffId] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showTeacherPass, setShowTeacherPass] = useState(false);

  // Admin form
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirmPassword, setAdminConfirmPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const parseJsonResponse = async <T,>(
    res: Response
  ): Promise<{ ok: boolean; status: number; data: T | null; isHtml: boolean }> => {
    const contentType = res.headers.get('content-type') || '';
    const text = await res.text();
    const looksHtml =
      contentType.includes('text/html') || /^\s*<!doctype|^\s*<html/i.test(text);
    if (looksHtml) {
      return { ok: false, status: res.status, data: null, isHtml: true };
    }
    try {
      const parsed = text ? (JSON.parse(text) as T) : null;
      return { ok: res.ok, status: res.status, data: parsed, isHtml: false };
    } catch {
      return { ok: false, status: res.status, data: null, isHtml: false };
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/auth/status', { credentials: 'include', cache: 'no-store' })
      .then((res) => parseJsonResponse<AuthStatusResponse>(res))
      .then((parsed) => {
        if (!active) return;
        if (parsed.ok && parsed.data) {
          setAuthStatus(parsed.data);
        } else {
          setAuthStatus({
            adminEnvConfigured: false,
            adminClaimed: false,
            requiresAdminSetup: false,
          });
        }
      })
      .catch(() => {
        if (active) {
          setAuthStatus({
            adminEnvConfigured: false,
            adminClaimed: false,
            requiresAdminSetup: false,
          });
        }
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    fetch('/api/college/branding', { credentials: 'include', cache: 'no-store' })
      .then((res) => parseJsonResponse<BrandingResponse>(res))
      .then((parsed) => {
        if (active && parsed.ok && parsed.data) {
          setBranding(parsed.data);
        }
      })
      .catch(() => {
        // Fallback to local settings
      });
    return () => {
      active = false;
    };
  }, []);

  const hasRemoteBranding =
    branding.source === 'supabase' || branding.source === 'memory';
  const pickField = (remoteVal: string | undefined, localVal: string | undefined): string => {
    if (hasRemoteBranding && remoteVal !== undefined) {
      return remoteVal;
    }
    return localVal ?? '';
  };

  const displayName = pickField(branding.collegeName, settings.collegeName) || settings.collegeName;
  const displaySubtitle = pickField(branding.collegeSubtitle, settings.collegeSubtitle);
  const displayEiin = pickField(branding.eiinCode, settings.eiinCode);
  const displaySession = pickField(branding.academicSession, settings.academicSession);
  const displayAddress = pickField(branding.address, settings.address);
  const displayPhone = pickField(branding.phone, settings.phone);
  const displayEmail = pickField(branding.email, settings.email);
  const displayWebsite = pickField(branding.website, settings.website);
  const displayLogo = hasRemoteBranding
    ? branding.logoUrl ?? settings.logoUrl
    : settings.logoUrl;

  const switchRole = (next: UserRole) => {
    setRoleTab(next);
    setErrorMessage('');
  };

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (!studentId.trim() || !studentPhone.trim()) {
      setErrorMessage('Please enter both your Student ID and registered Phone Number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login/student', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: studentId.trim(),
          phone: studentPhone.trim(),
        }),
      });
      const parsed = await parseJsonResponse<AuthSession & { error?: string }>(res);
      if (parsed.isHtml) {
        setErrorMessage('Authentication API endpoint is unavailable on this deployment.');
        return;
      }
      if (!parsed.ok || !parsed.data) {
        setErrorMessage(parsed.data?.error || 'Student login failed.');
        return;
      }
      onLoginSuccess(parsed.data);
    } catch {
      setErrorMessage('Unable to connect to authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    if (!staffId.trim() || !teacherPassword) {
      setErrorMessage('Please enter both your Staff ID and Password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login/teacher', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: staffId.trim(),
          password: teacherPassword,
        }),
      });
      const parsed = await parseJsonResponse<AuthSession & { error?: string }>(res);
      if (parsed.isHtml) {
        setErrorMessage('Authentication API endpoint is unavailable on this deployment.');
        return;
      }
      if (!parsed.ok || !parsed.data) {
        setErrorMessage(parsed.data?.error || 'Teacher login failed.');
        return;
      }
      onLoginSuccess(parsed.data);
    } catch {
      setErrorMessage('Unable to connect to authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const isFirstRunSetup = authStatus?.requiresAdminSetup === true;
    if (isFirstRunSetup) {
      if (adminPassword.trim().length < 6) {
        setErrorMessage('Admin password must be at least 6 characters long.');
        return;
      }
      if (adminPassword !== adminConfirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }
    } else if (!adminPassword) {
      setErrorMessage('Please enter the Admin password.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isFirstRunSetup ? '/api/auth/admin/setup' : '/api/auth/login/admin';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword }),
      });
      const parsed = await parseJsonResponse<AuthSession & { error?: string }>(res);
      if (parsed.isHtml) {
        setErrorMessage(
          'Authentication API route returned HTML instead of JSON. Ensure backend /api routes are active on this production host.'
        );
        return;
      }
      if (!parsed.ok || !parsed.data) {
        setErrorMessage(parsed.data?.error || 'Admin authentication failed.');
        return;
      }
      onLoginSuccess(parsed.data);
    } catch {
      setErrorMessage('Unable to connect to authentication server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        {/* Institution Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {displayLogo ? (
              <img
                src={displayLogo}
                alt={displayName}
                className="h-full w-full object-contain p-1.5"
              />
            ) : (
              <svg viewBox="0 0 36 36" className="h-10 w-10" aria-hidden="true">
                <rect width="36" height="36" rx="10" fill="#0F172A" />
                <path d="M18 8L28 13L18 18L8 13L18 8Z" fill="#FFFFFF" />
                <path
                  d="M11.5 16.5V22.5C11.5 24.4 14.4 26 18 26C21.6 26 24.5 24.4 24.5 22.5V16.5L18 19.8L11.5 16.5Z"
                  fill="#94A3B8"
                />
              </svg>
            )}
          </div>
          {(displayEiin || displaySession) && (
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              {[
                displayEiin ? `EIIN: ${displayEiin}` : '',
                displaySession ? `Session ${displaySession}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900">
            {displayName}
          </h1>
          {displaySubtitle && (
            <p className="mt-0.5 text-xs font-medium text-slate-600">
              {displaySubtitle}
            </p>
          )}
          {(displayAddress || displayPhone || displayEmail || displayWebsite) && (
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1 text-[11px] text-slate-500">
              {displayAddress && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                  <span>{displayAddress}</span>
                </span>
              )}
              {displayPhone && (
                <span className="inline-flex items-center gap-1 font-mono">
                  <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                  <span>{displayPhone}</span>
                </span>
              )}
              {displayEmail && (
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3 w-3 shrink-0 text-slate-400" />
                  <span>{displayEmail}</span>
                </span>
              )}
              {displayWebsite && (
                <span className="inline-flex items-center gap-1">
                  <Globe className="h-3 w-3 shrink-0 text-slate-400" />
                  <span>{displayWebsite}</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* Login Card */}
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          {/* Role Selector Tabs */}
          <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1.5 gap-1">
            <button
              type="button"
              onClick={() => switchRole('student')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                roleTab === 'student'
                  ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Student
            </button>
            <button
              type="button"
              onClick={() => switchRole('teacher')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                roleTab === 'teacher'
                  ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Teacher
            </button>
            <button
              type="button"
              onClick={() => switchRole('admin')}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors ${
                roleTab === 'admin'
                  ? 'bg-white text-slate-900 shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin
            </button>
          </div>

          <div className="p-6">
            {errorMessage && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* STUDENT LOGIN */}
            {roleTab === 'student' && (
              <form onSubmit={handleStudentSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Student Portal Sign In
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Sign in using your Student ID and registered Phone Number to view fees, receipts, admit cards, and ID card.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Student ID or Roll No
                  </label>
                  <div className="relative">
                    <UserCheck className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      placeholder="e.g. CL-2026-101 or 101"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Registered Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="tel"
                      required
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      placeholder="e.g. 01712-345101"
                      autoComplete="tel"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Sign In as Student
                </button>
              </form>
            )}

            {/* TEACHER LOGIN */}
            {roleTab === 'teacher' && (
              <form onSubmit={handleTeacherSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Faculty / Teacher Sign In
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Enter your Staff ID and the portal password assigned by the College Admin.
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Staff / Teacher ID
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                      placeholder="e.g. TCH-2026-01"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 font-mono text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showTeacherPass ? 'text' : 'password'}
                      required
                      value={teacherPassword}
                      onChange={(e) => setTeacherPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-slate-200 py-2.5 pr-10 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowTeacherPass((v) => !v)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                      aria-label={showTeacherPass ? 'Hide password' : 'Show password'}
                    >
                      {showTeacherPass ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Sign In as Teacher
                </button>
              </form>
            )}

            {/* ADMIN LOGIN / FIRST-RUN SETUP */}
            {roleTab === 'admin' && (
              <form onSubmit={handleAdminSubmit} className="space-y-4">
                {statusLoading ? (
                  <div className="flex items-center justify-center py-8 text-xs text-slate-500">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Checking Admin configuration...
                  </div>
                ) : authStatus?.requiresAdminSetup ? (
                  <>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-3 text-xs text-indigo-900">
                      <p className="font-bold">First-Run Admin Setup</p>
                      <p className="mt-0.5 text-indigo-700">
                        Create your Admin password to secure campus operations and manage teacher login passwords.
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Create Admin Password *
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showAdminPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          autoComplete="new-password"
                          className="w-full rounded-xl border border-slate-200 py-2.5 pr-10 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPass((v) => !v)}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                          aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                        >
                          {showAdminPass ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Confirm Admin Password *
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showAdminPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={adminConfirmPassword}
                          onChange={(e) => setAdminConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          autoComplete="new-password"
                          className="w-full rounded-xl border border-slate-200 py-2.5 pr-3 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-400"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Set Admin Password &amp; Enter
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Administrator Sign In
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Access full college administration, fee setup, student admissions, and teacher credentials.
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700">
                        Admin Password
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showAdminPass ? 'text' : 'password'}
                          required
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Enter Admin password"
                          autoComplete="current-password"
                          className="w-full rounded-xl border border-slate-200 py-2.5 pr-10 pl-9 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPass((v) => !v)}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                          aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                        >
                          {showAdminPass ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-400"
                    >
                      {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                      Sign In as Admin
                    </button>
                  </>
                )}
              </form>
            )}
          </div>
        </div>
      </div>

      <footer className="mt-8 text-center text-[11px] text-slate-400">
        Software Developed By Shoriful Islam
      </footer>
    </div>
  );
}
