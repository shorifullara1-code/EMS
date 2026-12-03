import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  GraduationCap,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { NoticePriority, NoticeTarget, ScrollingNotice } from '../types/college';
import { formatDateShort } from '../utils/formatters';
import { ScrollingNoticeTicker } from './ScrollingNoticeTicker';

interface NotificationsAdminViewProps {
  notices: ScrollingNotice[];
  onSaveNotices: (nextNotices: ScrollingNotice[]) => void;
}

const TARGET_OPTIONS: {
  id: NoticeTarget;
  label: string;
  hint: string;
}[] = [
  { id: 'both', label: 'Both (Teachers & Students)', hint: 'Shown in both panels' },
  { id: 'teacher', label: 'Teachers Only', hint: 'Shown only to teachers' },
  { id: 'student', label: 'Students Only', hint: 'Shown only in student portal' },
];

const PRIORITY_OPTIONS: {
  id: NoticePriority;
  label: string;
  badgeClass: string;
}[] = [
  { id: 'normal', label: 'Normal', badgeClass: 'bg-indigo-100 text-indigo-700' },
  { id: 'important', label: 'Important', badgeClass: 'bg-amber-100 text-amber-800' },
  { id: 'urgent', label: 'Urgent', badgeClass: 'bg-rose-100 text-rose-700' },
];

function getTargetBadge(target: NoticeTarget): { label: string; className: string } {
  switch (target) {
    case 'teacher':
      return { label: 'Teachers Only', className: 'bg-violet-50 text-violet-700 border-violet-200' };
    case 'student':
      return { label: 'Students Only', className: 'bg-sky-50 text-sky-700 border-sky-200' };
    default:
      return {
        label: 'Teachers & Students',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
  }
}

function getPriorityBadge(priority: NoticePriority): { label: string; className: string } {
  switch (priority) {
    case 'urgent':
      return { label: 'Urgent', className: 'bg-rose-600 text-white' };
    case 'important':
      return { label: 'Important', className: 'bg-amber-500 text-white' };
    default:
      return { label: 'Normal', className: 'bg-indigo-600 text-white' };
  }
}

export function NotificationsAdminView({
  notices,
  onSaveNotices,
}: NotificationsAdminViewProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [target, setTarget] = useState<NoticeTarget>('both');
  const [priority, setPriority] = useState<NoticePriority>('normal');
  const [expiresAt, setExpiresAt] = useState('');
  const [isActive, setIsActive] = useState(true);

  const [filterTarget, setFilterTarget] = useState<'all' | NoticeTarget>('all');
  const [previewAudience, setPreviewAudience] = useState<'teacher' | 'student'>('student');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState('');
  const [formError, setFormError] = useState('');

  const today = new Date().toISOString().slice(0, 10);

  const counts = useMemo(() => {
    const activeCount = notices.filter(
      (n) => n.isActive && (!n.expiresAt || n.expiresAt >= today)
    ).length;
    const teacherVisibleCount = notices.filter(
      (n) =>
        n.isActive &&
        (!n.expiresAt || n.expiresAt >= today) &&
        (n.target === 'teacher' || n.target === 'both')
    ).length;
    const studentVisibleCount = notices.filter(
      (n) =>
        n.isActive &&
        (!n.expiresAt || n.expiresAt >= today) &&
        (n.target === 'student' || n.target === 'both')
    ).length;
    return {
      total: notices.length,
      activeCount,
      teacherVisibleCount,
      studentVisibleCount,
      both: notices.filter((n) => n.target === 'both').length,
      teacher: notices.filter((n) => n.target === 'teacher').length,
      student: notices.filter((n) => n.target === 'student').length,
    };
  }, [notices, today]);

  const filteredNotices = useMemo(() => {
    const list =
      filterTarget === 'all'
        ? notices
        : notices.filter((item) => item.target === filterTarget);
    return [...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [notices, filterTarget]);

  const showSuccess = (msg: string) => {
    setFeedback(msg);
    setTimeout(() => setFeedback(''), 3500);
  };

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setMessage('');
    setTarget('both');
    setPriority('normal');
    setExpiresAt('');
    setIsActive(true);
    setFormError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedMessage = message.trim();
    const trimmedTitle = title.trim();

    if (!trimmedMessage) {
      setFormError('Please enter the scrolling notification message.');
      return;
    }

    const now = new Date().toISOString();
    if (editingId) {
      const updated = notices.map((item) =>
        item.id === editingId
          ? {
              ...item,
              title: trimmedTitle,
              message: trimmedMessage,
              target,
              priority,
              isActive,
              expiresAt: expiresAt.trim() || undefined,
              updatedAt: now,
            }
          : item
      );
      onSaveNotices(updated);
      resetForm();
      showSuccess('Scrolling notification updated and synced.');
    } else {
      const newNotice: ScrollingNotice = {
        id: `ntc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: trimmedTitle,
        message: trimmedMessage,
        target,
        priority,
        isActive,
        expiresAt: expiresAt.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };
      onSaveNotices([newNotice, ...notices]);
      resetForm();
      showSuccess('Scrolling notification published.');
    }
  };

  const handleEdit = (item: ScrollingNotice) => {
    setEditingId(item.id);
    setTitle(item.title);
    setMessage(item.message);
    setTarget(item.target);
    setPriority(item.priority);
    setExpiresAt(item.expiresAt ?? '');
    setIsActive(item.isActive);
    setFormError('');
    setConfirmDeleteId(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleActive = (id: string) => {
    const now = new Date().toISOString();
    const next = notices.map((item) =>
      item.id === id ? { ...item, isActive: !item.isActive, updatedAt: now } : item
    );
    onSaveNotices(next);
  };

  const handleDelete = (id: string) => {
    const next = notices.filter((item) => item.id !== id);
    onSaveNotices(next);
    if (editingId === id) {
      resetForm();
    }
    setConfirmDeleteId(null);
    showSuccess('Notification removed.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Scrolling Notifications
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Publish live scrolling ticker notices separately for Teachers, Students, or Both.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700">
            <Users className="h-3.5 w-3.5 text-violet-600" />
            Teacher Ticker: {counts.teacherVisibleCount}
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700">
            <GraduationCap className="h-3.5 w-3.5 text-sky-600" />
            Student Ticker: {counts.studentVisibleCount}
          </span>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Live Preview Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Eye className="h-4 w-4 text-indigo-600" />
            <h2 className="font-display text-sm font-bold text-slate-900">
              Live Ticker Preview
            </h2>
          </div>

          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setPreviewAudience('student')}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                previewAudience === 'student'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Student Portal View ({counts.studentVisibleCount})
            </button>
            <button
              type="button"
              onClick={() => setPreviewAudience('teacher')}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                previewAudience === 'teacher'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Teacher Panel View ({counts.teacherVisibleCount})
            </button>
          </div>
        </div>

        {(previewAudience === 'teacher'
          ? counts.teacherVisibleCount
          : counts.studentVisibleCount) > 0 ? (
          <ScrollingNoticeTicker notices={notices} audience={previewAudience} />
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-4 text-center text-xs text-slate-500">
            No active scrolling notices for{' '}
            {previewAudience === 'teacher' ? 'Teachers' : 'Students'} right now. Create one below
            to display it here.
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Create / Edit Notice Form */}
        <div className="lg:col-span-5">
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Megaphone className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    {editingId ? 'Edit Notification' : 'Create Scrolling Notice'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Choose audience and publish immediately
                  </p>
                </div>
              </div>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel
                </button>
              )}
            </div>

            {formError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                {formError}
              </div>
            )}

            {/* Audience Target */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Target Audience
              </label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-1">
                {TARGET_OPTIONS.map((opt) => {
                  const selected = target === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTarget(opt.id)}
                      className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                        selected
                          ? 'border-indigo-600 bg-indigo-50/70 text-indigo-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="text-xs font-bold">{opt.label}</span>
                      <span className="text-[11px] text-slate-500">{opt.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Priority & Expiry */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Priority Level
                </label>
                <div className="flex gap-1.5">
                  {PRIORITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPriority(opt.id)}
                      className={`flex-1 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                        priority === opt.id
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="notice-expiry"
                  className="mb-1.5 block text-xs font-semibold text-slate-700"
                >
                  Auto-Expire Date (Optional)
                </label>
                <input
                  id="notice-expiry"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Title */}
            <div>
              <label
                htmlFor="notice-title"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Headline / Subject (Optional)
              </label>
              <input
                id="notice-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Exam Schedule Update / Fee Deadline"
                maxLength={100}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {/* Scrolling Message */}
            <div>
              <label
                htmlFor="notice-message"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Scrolling Notification Text <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="notice-message"
                rows={4}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  if (formError) setFormError('');
                }}
                placeholder="Write the notice text that will scroll across Teacher and/or Student screens..."
                maxLength={600}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <p className="mt-1 text-right text-[11px] text-slate-400">
                {message.length}/600 characters
              </p>
            </div>

            {/* Active Checkbox */}
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs font-semibold text-slate-700">
                Active (show in scrolling ticker immediately)
              </span>
            </label>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              {editingId ? <CheckCircle2 className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {editingId ? 'Save Notice Changes' : 'Publish Scrolling Notice'}
            </button>
          </form>
        </div>

        {/* Notice Board Management List */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="mb-4 flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  All Notifications ({notices.length})
                </h2>
                <p className="text-xs text-slate-500">
                  {counts.activeCount} currently active scrolling notice(s)
                </p>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `All (${counts.total})` },
                    { id: 'both', label: `Both (${counts.both})` },
                    { id: 'teacher', label: `Teachers (${counts.teacher})` },
                    { id: 'student', label: `Students (${counts.student})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTarget(tab.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                      filterTarget === tab.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredNotices.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-6 py-12 text-center">
                <Megaphone className="mx-auto h-8 w-8 text-slate-300" />
                <p className="mt-2.5 text-sm font-semibold text-slate-700">
                  No notifications in this category
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Use the form on the left to publish a scrolling notice for Teachers, Students, or
                  Both.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredNotices.map((item) => {
                  const targetMeta = getTargetBadge(item.target);
                  const priorityMeta = getPriorityBadge(item.priority);
                  const isExpired = Boolean(item.expiresAt && item.expiresAt < today);
                  const isLive = item.isActive && !isExpired;

                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 transition-colors ${
                        editingId === item.id
                          ? 'border-indigo-400 bg-indigo-50/30'
                          : isLive
                          ? 'border-slate-200 bg-white'
                          : 'border-slate-200 bg-slate-50/80 opacity-85'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${priorityMeta.className}`}
                          >
                            {priorityMeta.label}
                          </span>
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${targetMeta.className}`}
                          >
                            {targetMeta.label}
                          </span>
                          {isExpired ? (
                            <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-700 uppercase">
                              Expired
                            </span>
                          ) : item.isActive ? (
                            <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 uppercase">
                              Live
                            </span>
                          ) : (
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 uppercase">
                              Paused
                            </span>
                          )}
                        </div>

                        <span className="text-[11px] text-slate-400">
                          Updated {formatDateShort(item.updatedAt.slice(0, 10))}
                        </span>
                      </div>

                      {item.title && (
                        <h3 className="mt-2 font-display text-sm font-bold text-slate-900">
                          {item.title}
                        </h3>
                      )}
                      <p className="mt-1 text-xs leading-relaxed text-slate-700">{item.message}</p>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                        <span className="text-[11px] text-slate-500">
                          {item.expiresAt
                            ? `Expires: ${formatDateShort(item.expiresAt)}`
                            : 'No expiry date'}
                        </span>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(item.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            {item.isActive ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5 text-amber-600" />
                                Pause
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-600" />
                                Activate
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleEdit(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5 text-indigo-600" />
                            Edit
                          </button>

                          {confirmDeleteId === item.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                className="rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                              >
                                Confirm Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                Keep
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
