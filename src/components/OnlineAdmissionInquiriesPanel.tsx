import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Inbox,
  Loader2,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type { CollegeSettings, WebsiteAdmissionInquiry, WebsiteConfig } from '../types/college';
import { emitAppToast, formatBdDateTime, getBdNow } from '../utils/smsService';
import { resolveWebsiteConfig } from '../utils/websiteDefaults';

interface OnlineAdmissionInquiriesPanelProps {
  settings: CollegeSettings;
  authToken?: string;
  onInquiriesUpdated?: (nextInquiries: WebsiteAdmissionInquiry[]) => void;
  onUpdateSettings?: (patch: Partial<CollegeSettings>) => void;
}

function getDefaultVisitDateIso(): string {
  const tomorrow = new Date(getBdNow().getTime() + 24 * 60 * 60 * 1000);
  const y = tomorrow.getUTCFullYear();
  const m = String(tomorrow.getUTCMonth() + 1).padStart(2, '0');
  const d = String(tomorrow.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatVisitDateNice(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [yy, mm, dd] = isoDate.split('-').map(Number);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(yy, mm - 1, dd, 6, 0, 0)));
}

function buildAuthHeaders(authToken?: string): HeadersInit {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return headers;
}

export function OnlineAdmissionInquiriesPanel({
  settings,
  authToken,
  onInquiriesUpdated,
  onUpdateSettings,
}: OnlineAdmissionInquiriesPanelProps) {
  const baseWebsiteConfig = useMemo<WebsiteConfig>(
    () => resolveWebsiteConfig(settings),
    [settings]
  );

  const [inquiries, setInquiries] = useState<WebsiteAdmissionInquiry[]>(
    () => baseWebsiteConfig.inquiries ?? []
  );
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'new' | 'approved' | 'reviewed'>('all');

  // Approve modal / inline state
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [visitDate, setVisitDate] = useState<string>(() => getDefaultVisitDateIso());
  const [visitTime, setVisitTime] = useState<string>('10:00 AM');
  const [approvalNote, setApprovalNote] = useState<string>('');
  const [submittingApprove, setSubmittingApprove] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    setInquiries(baseWebsiteConfig.inquiries ?? []);
  }, [baseWebsiteConfig.inquiries]);

  const syncToParent = useCallback(
    (nextList: WebsiteAdmissionInquiry[]) => {
      setInquiries(nextList);
      onInquiriesUpdated?.(nextList);
      onUpdateSettings?.({
        websiteConfig: {
          ...baseWebsiteConfig,
          inquiries: nextList,
        },
      });
    },
    [baseWebsiteConfig, onInquiriesUpdated, onUpdateSettings]
  );

  const fetchLatest = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/admission-inquiries', {
        method: 'GET',
        credentials: 'include',
        headers: buildAuthHeaders(authToken),
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiries?: WebsiteAdmissionInquiry[];
        error?: string;
      };
      if (res.ok && Array.isArray(data.inquiries)) {
        syncToParent(data.inquiries);
      } else if (!res.ok) {
        emitAppToast(data.error || 'Could not load online admission forms.', 'error');
      }
    } catch {
      emitAppToast('Network error while refreshing admission forms.', 'error');
    } finally {
      setLoading(false);
    }
  }, [authToken, syncToParent]);

  useEffect(() => {
    void fetchLatest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const counts = useMemo(() => {
    let newCount = 0;
    let approvedCount = 0;
    let reviewedCount = 0;
    for (const inq of inquiries) {
      if (inq.status === 'approved') approvedCount += 1;
      else if (inq.status === 'reviewed') reviewedCount += 1;
      else newCount += 1;
    }
    return { all: inquiries.length, new: newCount, approved: approvedCount, reviewed: reviewedCount };
  }, [inquiries]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return inquiries;
    return inquiries.filter((i) => i.status === statusFilter);
  }, [inquiries, statusFilter]);

  const openApprovePanel = (inq: WebsiteAdmissionInquiry) => {
    setApprovingId(inq.id);
    setVisitDate(inq.visitDate || getDefaultVisitDateIso());
    setVisitTime(inq.visitTime || '10:00 AM');
    setApprovalNote(inq.approvalNote || '');
    setConfirmDeleteId(null);
  };

  const handleConfirmApprove = async (inq: WebsiteAdmissionInquiry) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) {
      emitAppToast('Please select a valid college visit date.', 'error');
      return;
    }
    setSubmittingApprove(true);
    try {
      const res = await fetch(`/api/admin/admission-inquiries/${encodeURIComponent(inq.id)}/approve`, {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(authToken),
        body: JSON.stringify({
          visitDate,
          visitTime: visitTime.trim(),
          note: approvalNote.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiries?: WebsiteAdmissionInquiry[];
        smsSent?: boolean;
        smsError?: string;
        error?: string;
      };
      if (!res.ok) {
        emitAppToast(data.error || 'Could not approve application.', 'error');
        return;
      }
      if (Array.isArray(data.inquiries)) {
        syncToParent(data.inquiries);
      }
      setApprovingId(null);
      if (data.smsSent) {
        emitAppToast(
          `Approved! SMS sent to ${inq.phone} with visit date ${formatVisitDateNice(visitDate)}.`,
          'success'
        );
      } else {
        emitAppToast(
          `Approved, but SMS could not be sent: ${data.smsError || 'Check SMS Settings.'}`,
          'error'
        );
      }
    } catch {
      emitAppToast('Network error while approving application.', 'error');
    } finally {
      setSubmittingApprove(false);
    }
  };

  const handleMarkReviewed = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/admission-inquiries/${encodeURIComponent(id)}/review`, {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(authToken),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiries?: WebsiteAdmissionInquiry[];
        error?: string;
      };
      if (res.ok && Array.isArray(data.inquiries)) {
        syncToParent(data.inquiries);
        emitAppToast('Marked as reviewed.', 'info');
      } else {
        emitAppToast(data.error || 'Could not update status.', 'error');
      }
    } catch {
      emitAppToast('Network error while updating status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/admission-inquiries/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: buildAuthHeaders(authToken),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        inquiries?: WebsiteAdmissionInquiry[];
        error?: string;
      };
      if (res.ok && Array.isArray(data.inquiries)) {
        syncToParent(data.inquiries);
        setConfirmDeleteId(null);
        emitAppToast('Online admission application deleted.', 'info');
      } else {
        emitAppToast(data.error || 'Could not delete application.', 'error');
      }
    } catch {
      emitAppToast('Network error while deleting application.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const schoolName = settings.collegeName || 'our college';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-xs">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
            <Inbox className="h-5 w-5 text-teal-600" />
            Online Admission Applications ({inquiries.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            All forms submitted from your public website. Approve any application and pick a visit
            date to automatically send an approval SMS via your SMS API.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void fetchLatest()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Filter Chips */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'all', label: `All (${counts.all})` },
            { id: 'new', label: `New (${counts.new})` },
            { id: 'approved', label: `Approved (${counts.approved})` },
            { id: 'reviewed', label: `Reviewed (${counts.reviewed})` },
          ] as const
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setStatusFilter(chip.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              statusFilter === chip.id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
          {inquiries.length === 0
            ? 'No online admission forms received from the website yet.'
            : 'No applications match this filter.'}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((inq) => {
            const refId = inq.id.slice(-6).toUpperCase();
            const isApproving = approvingId === inq.id;
            const previewDate = formatVisitDateNice(visitDate);
            const previewTime = visitTime.trim() ? ` at ${visitTime.trim()}` : '';
            const previewNote = approvalNote.trim() ? ` Note: ${approvalNote.trim()}` : '';
            const previewText = `Congratulations ${inq.guardianName}! Online admission application for ${inq.studentName} (Class: ${inq.applyingClass}, Ref: ${refId}) is APPROVED. Please visit ${schoolName} on ${previewDate}${previewTime} to complete admission.${previewNote}`;

            return (
              <div
                key={inq.id}
                className={`rounded-xl border p-4 transition-colors ${
                  inq.status === 'approved'
                    ? 'border-emerald-200 bg-emerald-50/30'
                    : inq.status === 'new'
                    ? 'border-amber-200 bg-amber-50/20'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-900 text-sm">{inq.studentName}</span>
                      <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-700 border border-blue-200">
                        Class: {inq.applyingClass}
                      </span>
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600">
                        Ref: {refId}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 font-bold ${
                          inq.status === 'approved'
                            ? 'bg-emerald-100 text-emerald-800'
                            : inq.status === 'new'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {inq.status === 'approved'
                          ? 'Approved'
                          : inq.status === 'new'
                          ? 'New Application'
                          : 'Reviewed'}
                      </span>
                      {inq.phoneVerified && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          <ShieldCheck className="h-3 w-3" />
                          OTP Verified
                        </span>
                      )}
                    </div>

                    <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600">
                      <span>
                        Guardian: <strong className="text-slate-800">{inq.guardianName}</strong>
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-900 tabular-nums">
                        <Phone className="h-3 w-3 text-slate-400" />
                        {inq.phone}
                      </span>
                      {inq.previousSchool && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span>Prev School: {inq.previousSchool}</span>
                        </>
                      )}
                    </p>

                    {inq.message && (
                      <p className="rounded-lg bg-white/80 border border-slate-100 px-2.5 py-1.5 text-xs text-slate-600">
                        {inq.message}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3 w-3 text-slate-400" />
                        Submitted: {formatBdDateTime(inq.createdAt)}
                      </span>
                      {inq.status === 'approved' && inq.visitDate && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                          <Calendar className="h-3 w-3 text-emerald-600" />
                          Visit: {formatVisitDateNice(inq.visitDate)}
                          {inq.visitTime ? ` · ${inq.visitTime}` : ''}
                        </span>
                      )}
                      {inq.status === 'approved' && (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            inq.approvalSmsSent ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          <MessageSquare className="h-3 w-3" />
                          {inq.approvalSmsSent ? 'Approval SMS Sent' : 'SMS Failed'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => (isApproving ? setApprovingId(null) : openApprovePanel(inq))}
                      disabled={busyId === inq.id}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                        inq.status === 'approved'
                          ? 'border border-emerald-300 bg-white text-emerald-700 hover:bg-emerald-50'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {inq.status === 'approved' ? 'Update Date & Re-send SMS' : 'Approve & Send SMS'}
                    </button>

                    {inq.status === 'new' && (
                      <button
                        type="button"
                        onClick={() => void handleMarkReviewed(inq.id)}
                        disabled={busyId === inq.id}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                      >
                        Mark Reviewed
                      </button>
                    )}

                    {confirmDeleteId === inq.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleDelete(inq.id)}
                          disabled={busyId === inq.id}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          {busyId === inq.id ? '...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(inq.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        title="Delete application"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {/* Inline Approve & Visit Date SMS Form */}
                {isApproving && (
                  <div className="mt-4 rounded-xl border border-emerald-300 bg-white p-4 space-y-3 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-emerald-900">
                        Select College Visit Date &amp; Send Approval SMS to {inq.phone}
                      </p>
                      <button
                        type="button"
                        onClick={() => setApprovingId(null)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        aria-label="Close"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-700">
                          College Visit Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={visitDate}
                          onChange={(e) => setVisitDate(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-700">
                          Visit Time (Optional)
                        </label>
                        <input
                          type="text"
                          value={visitTime}
                          onChange={(e) => setVisitTime(e.target.value)}
                          placeholder="e.g. 10:00 AM"
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-bold text-slate-700">
                          Extra Note / Documents (Optional)
                        </label>
                        <input
                          type="text"
                          value={approvalNote}
                          onChange={(e) => setApprovalNote(e.target.value)}
                          placeholder="e.g. Bring birth cert & 2 photos"
                          className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">
                        SMS Preview
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-800">{previewText}</p>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setApprovingId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleConfirmApprove(inq)}
                        disabled={submittingApprove || !visitDate}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {submittingApprove ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        {submittingApprove ? 'Approving & Sending SMS...' : 'Confirm Approve & Send SMS'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
