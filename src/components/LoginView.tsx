import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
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
  PhoneCall,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { AuthSession, CollegeSettings, UserRole } from '../types/college';

interface LoginViewProps {
  settings: CollegeSettings;
  onLoginSuccess: (session: AuthSession) => void;
  initialRole?: UserRole;
  loginContext?: 'admin' | 'staff' | 'student' | 'teacher';
  onBackToWebsite?: () => void;
}

interface AuthStatusResponse {
  adminEnvConfigured: boolean;
  adminClaimed: boolean;
  requiresAdminSetup: boolean;
}

interface BrandingResponse extends Partial<CollegeSettings> {
  source?: 'supabase' | 'memory' | 'default';
}

export function LoginView({
  settings,
  onLoginSuccess,
  initialRole = 'student',
  loginContext,
  onBackToWebsite,
}: LoginViewProps) {
  const [roleTab, setRoleTab] = useState<UserRole>(initialRole);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [branding, setBranding] = useState<BrandingResponse>({});

  useEffect(() => {
    setRoleTab(initialRole);
    setErrorMessage('');
  }, [initialRole]);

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
    <div className="relative flex min-h-screen flex-col justify-between overflow-x-hidden bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      {/* Subtle Architectural Backdrop */}
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(79,70,229,0.08),_transparent_60%)]"
        aria-hidden="true"
      />

      <div className="relative mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center">
        {onBackToWebsite && (
          <div className="mb-4 flex justify-start">
            <button
              type="button"
              onClick={onBackToWebsite}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-100 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Website
            </button>
          </div>
        )}
        {/* Institution Header */}
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3.5 flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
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
                  fill="#A5B4FC"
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
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-slate-900 sm:text-[26px]">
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
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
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
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_50px_-24px_rgba(15,23,42,0.22)]">
          <div
            className="h-1 w-full bg-gradient-to-r from-slate-900 via-indigo-600 to-slate-900"
            aria-hidden="true"
          />

          {/* Role Selector Tabs */}
          <div className="border-b border-slate-100 bg-slate-50/70 p-2">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/60 p-1">
              <button
                type="button"
                onClick={() => switchRole('student')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  roleTab === 'student'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap
                  className={`h-3.5 w-3.5 ${
                    roleTab === 'student' ? 'text-indigo-600' : 'text-slate-500'
                  }`}
                />
                Student
              </button>
              <button
                type="button"
                onClick={() => switchRole('teacher')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  roleTab === 'teacher'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users
                  className={`h-3.5 w-3.5 ${
                    roleTab === 'teacher' ? 'text-indigo-600' : 'text-slate-500'
                  }`}
                />
                Teacher
              </button>
              <button
                type="button"
                onClick={() => switchRole('admin')}
                className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-all ${
                  roleTab === 'admin'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck
                  className={`h-3.5 w-3.5 ${
                    roleTab === 'admin' ? 'text-indigo-600' : 'text-slate-500'
                  }`}
                />
                Admin
              </button>
            </div>
          </div>

          <div className="p-6 sm:p-7">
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
                  <h2 className="font-display text-lg font-bold tracking-tight text-slate-900">
                    Student Portal Sign In
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Sign in using your Student ID and registered Phone Number to view fees, receipts, admit cards, and ID card.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Student ID or Roll No
                  </label>
                  <div className="relative">
                    <UserCheck className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={studentId}
                      onChange={(e) => setStudentId(e.target.value)}
                      placeholder="e.g. 26501 or Roll 101"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 font-mono text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Registered Phone Number
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="tel"
                      required
                      value={studentPhone}
                      onChange={(e) => setStudentPhone(e.target.value)}
                      placeholder="e.g. 01712-345101"
                      autoComplete="tel"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 font-mono text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
                  Sign In as Student
                </button>
              </form>
            )}

            {/* TEACHER LOGIN */}
            {roleTab === 'teacher' && (
              <form onSubmit={handleTeacherSubmit} className="space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold tracking-tight text-slate-900">
                    {loginContext === 'staff' ? 'Staff / Faculty Sign In' : 'Faculty / Teacher Sign In'}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    Enter your Staff ID and the portal password assigned by the College Admin.
                  </p>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Staff / Teacher ID
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={staffId}
                      onChange={(e) => setStaffId(e.target.value)}
                      placeholder="e.g. TCH-2026-01"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 font-mono text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showTeacherPass ? 'text' : 'password'}
                      required
                      value={teacherPassword}
                      onChange={(e) => setTeacherPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-10 pl-10 text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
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
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-400"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ArrowRight className="h-4 w-4" />
                  )}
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
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Create Admin Password *
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showAdminPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          autoComplete="new-password"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-10 pl-10 text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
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
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Confirm Admin Password *
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showAdminPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={adminConfirmPassword}
                          onChange={(e) => setAdminConfirmPassword(e.target.value)}
                          placeholder="Re-enter password"
                          autoComplete="new-password"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-3.5 pl-10 text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-400"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ArrowRight className="h-4 w-4" />
                      )}
                      Set Admin Password &amp; Enter
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <h2 className="font-display text-lg font-bold tracking-tight text-slate-900">
                        Administrator Sign In
                      </h2>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">
                        Access full college administration, fee setup, student admissions, and teacher credentials.
                      </p>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Admin Password
                      </label>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type={showAdminPass ? 'text' : 'password'}
                          required
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                          placeholder="Enter Admin password"
                          autoComplete="current-password"
                          className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-2.5 pr-10 pl-10 text-sm text-slate-900 transition-all focus:border-indigo-600 focus:bg-white focus:ring-3 focus:ring-indigo-600/10 focus:outline-none"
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
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-600 disabled:cursor-not-allowed disabled:bg-slate-400"
                    >
                      {submitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ArrowRight className="h-4 w-4" />
                      )}
                      Sign In as Admin
                    </button>
                  </>
                )}
              </form>
            )}
          </div>
        </div>

        {/* Developer Support & Contact Card Below Login Panel */}
        <div className="mt-5 rounded-xl border border-slate-200/90 bg-white/90 px-4 py-3 text-center shadow-2xs backdrop-blur-xs">
          <p className="font-display text-xs font-semibold tracking-tight text-slate-700">
            Software Developed By Shoriful Islam
          </p>
          <div className="mt-1.5 flex items-center justify-center border-t border-slate-100 pt-2">
            <a
              href="tel:01346614732"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-indigo-700"
            >
              <PhoneCall className="h-3.5 w-3.5 text-indigo-600" />
              <span>Contact With Developer</span>
              <span className="text-slate-300" aria-hidden="true">
                ·
              </span>
              <span className="font-mono font-bold tracking-tight text-indigo-700 tabular-nums">
                01346614732
              </span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
