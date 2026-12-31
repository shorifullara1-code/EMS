import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Loader2,
  Megaphone,
  MessageSquareText,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  CollegeClass,
  CollegeSettings,
  SmsAuthMode,
  SmsConfigPublic,
  SmsLogEntry,
  SmsLogStatus,
  SmsLogType,
  Student,
} from '../types/college';
import {
  DEFAULT_DUE_SMS_TEMPLATE,
  DEFAULT_LATE_SMS_TEMPLATE,
  calculateSmsParts,
  clearSmsLogs,
  emitAppToast,
  fetchSmsConfig,
  fetchSmsLogs,
  getStudentPreferredPhone,
  saveSmsConfig,
  sendSMS,
  sendSMSCampaign,
} from '../utils/smsService';

type SmsCenterTab = 'settings' | 'campaign' | 'logs';
type CampaignAudience = 'all' | 'class' | 'due' | 'custom';

interface SmsCenterViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  authToken?: string;
  getStudentFinancials: (studentId: string) => {
    totalDue: number;
  };
  onSmsStatusChanged?: () => void;
}

const LOG_TYPE_STYLES: Record<SmsLogType, string> = {
  late: 'bg-amber-100 text-amber-800 border-amber-200',
  due: 'bg-rose-100 text-rose-800 border-rose-200',
  campaign: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  test: 'bg-sky-100 text-sky-800 border-sky-200',
};

const LOG_TYPE_LABELS: Record<SmsLogType, string> = {
  late: 'Late',
  due: 'Due',
  campaign: 'Campaign',
  test: 'Test',
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SmsCenterView({
  students,
  classes,
  classMap,
  settings,
  authToken,
  getStudentFinancials,
  onSmsStatusChanged,
}: SmsCenterViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<SmsCenterTab>('settings');

  // Config State
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savedConfig, setSavedConfig] = useState<SmsConfigPublic | null>(null);
  const [configError, setConfigError] = useState('');
  const [configNotice, setConfigNotice] = useState('');

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [clearSavedKey, setClearSavedKey] = useState(false);
  const [senderId, setSenderId] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [campaignEndpointUrl, setCampaignEndpointUrl] = useState('');
  const [authMode, setAuthMode] = useState<SmsAuthMode>('bearer');
  const [autoLateSmsEnabled, setAutoLateSmsEnabled] = useState(false);
  const [lateTemplate, setLateTemplate] = useState(DEFAULT_LATE_SMS_TEMPLATE);
  const [dueTemplate, setDueTemplate] = useState(DEFAULT_DUE_SMS_TEMPLATE);

  // Test SMS State
  const [testPhone, setTestPhone] = useState('');
  const [testMessage, setTestMessage] = useState(
    `Test SMS from ${settings.collegeName || 'CampusLedger'} SMS Gateway.`
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  // Campaign State
  const [audience, setAudience] = useState<CampaignAudience>('all');
  const [campaignClassId, setCampaignClassId] = useState(classes[0]?.id ?? '');
  const [customNumbersText, setCustomNumbersText] = useState('');
  const [campaignTitle, setCampaignTitle] = useState('');
  const [campaignMessage, setCampaignMessage] = useState('');
  const [sendingCampaign, setSendingCampaign] = useState(false);
  const [campaignSummary, setCampaignSummary] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // Log State
  const [logs, setLogs] = useState<SmsLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);
  const [confirmClearLogs, setConfirmClearLogs] = useState(false);
  const [logSearch, setLogSearch] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<'all' | SmsLogType>('all');
  const [logStatusFilter, setLogStatusFilter] = useState<'all' | SmsLogStatus>('all');

  const applyConfigToForm = useCallback((cfg: SmsConfigPublic) => {
    setSavedConfig(cfg);
    setSenderId(cfg.senderId || '');
    setEndpointUrl(cfg.endpointUrl || '');
    setCampaignEndpointUrl(cfg.campaignEndpointUrl || '');
    setAuthMode(cfg.authMode || 'bearer');
    setAutoLateSmsEnabled(Boolean(cfg.autoLateSmsEnabled));
    setLateTemplate(cfg.lateTemplate || DEFAULT_LATE_SMS_TEMPLATE);
    setDueTemplate(cfg.dueTemplate || DEFAULT_DUE_SMS_TEMPLATE);
    setApiKeyInput('');
    setClearSavedKey(false);
  }, []);

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    setConfigError('');
    const res = await fetchSmsConfig(authToken);
    setLoadingConfig(false);
    if (res.ok) {
      applyConfigToForm(res.config);
    } else {
      setConfigError(res.error);
    }
  }, [authToken, applyConfigToForm]);

  const loadLogs = useCallback(async () => {
    setLoadingLogs(true);
    const res = await fetchSmsLogs(authToken);
    setLoadingLogs(false);
    if (res.ok) {
      setLogs(res.logs);
    }
  }, [authToken]);

  useEffect(() => {
    void loadConfig();
    void loadLogs();
  }, [loadConfig, loadLogs]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigError('');
    setConfigNotice('');

    const res = await saveSmsConfig(
      {
        apiKey: apiKeyInput.trim() || undefined,
        clearApiKey: clearSavedKey || undefined,
        senderId: senderId.trim(),
        endpointUrl: endpointUrl.trim(),
        campaignEndpointUrl: campaignEndpointUrl.trim(),
        authMode,
        autoLateSmsEnabled,
        lateTemplate: lateTemplate.trim() || DEFAULT_LATE_SMS_TEMPLATE,
        dueTemplate: dueTemplate.trim() || DEFAULT_DUE_SMS_TEMPLATE,
      },
      authToken
    );

    setSavingConfig(false);
    if (!res.ok) {
      setConfigError(res.error);
      emitAppToast(res.error, 'error');
      return;
    }

    applyConfigToForm(res.config);
    setConfigNotice('SMS settings saved securely on the server.');
    emitAppToast('SMS settings saved securely.', 'success');
    onSmsStatusChanged?.();
  };

  const handleQuickToggleAutoLate = async () => {
    const nextVal = !autoLateSmsEnabled;
    setAutoLateSmsEnabled(nextVal);
    const res = await saveSmsConfig({ autoLateSmsEnabled: nextVal }, authToken);
    if (!res.ok) {
      setAutoLateSmsEnabled(!nextVal);
      emitAppToast(res.error, 'error');
      return;
    }
    setSavedConfig(res.config);
    emitAppToast(
      `Auto Late Attendance SMS turned ${nextVal ? 'ON' : 'OFF'}.`,
      nextVal ? 'success' : 'info'
    );
    onSmsStatusChanged?.();
  };

  const handleSendTestSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim() || !testMessage.trim()) return;
    setSendingTest(true);
    setTestResult(null);
    const res = await sendSMS(testPhone.trim(), testMessage.trim(), {
      type: 'test',
      recipientName: 'Test Recipient',
      authToken,
    });
    setSendingTest(false);
    setTestResult({
      ok: res.ok,
      text: res.ok
        ? `Test SMS accepted and logged (${res.status ? `HTTP ${res.status}` : 'OK'}).`
        : res.error || 'Test SMS failed.',
    });
    void loadLogs();
  };

  // Campaign Recipients Resolver
  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );

  const campaignRecipients = useMemo(() => {
    const dedup = new Map<string, { to: string; name?: string; subtitle?: string }>();

    const addNumber = (rawPhone: string, name?: string, subtitle?: string) => {
      const cleaned = rawPhone.replace(/[^\d+]/g, '').trim();
      if (cleaned.replace(/\D/g, '').length < 6) return;
      if (!dedup.has(cleaned)) {
        dedup.set(cleaned, { to: cleaned, name, subtitle });
      }
    };

    if (audience === 'all') {
      activeStudents.forEach((stu) => {
        const cls = classMap.get(stu.classId);
        addNumber(
          getStudentPreferredPhone(stu),
          stu.name,
          `${cls?.code ?? cls?.name ?? 'Class'} · Roll ${stu.rollNo}`
        );
      });
    } else if (audience === 'class') {
      activeStudents
        .filter((stu) => stu.classId === campaignClassId)
        .forEach((stu) => {
          const cls = classMap.get(stu.classId);
          addNumber(
            getStudentPreferredPhone(stu),
            stu.name,
            `${cls?.code ?? cls?.name ?? 'Class'} · Sec ${stu.section} · Roll ${stu.rollNo}`
          );
        });
    } else if (audience === 'due') {
      activeStudents
        .filter((stu) => getStudentFinancials(stu.id).totalDue > 0)
        .forEach((stu) => {
          const due = getStudentFinancials(stu.id).totalDue;
          addNumber(
            getStudentPreferredPhone(stu),
            stu.name,
            `Due ${Math.round(due).toLocaleString()} BDT`
          );
        });
    } else {
      customNumbersText
        .split(/[\n,;]+/)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .forEach((chunk) => addNumber(chunk, 'Custom Number'));
    }

    return Array.from(dedup.values());
  }, [audience, activeStudents, campaignClassId, classMap, customNumbersText, getStudentFinancials]);

  const smsCounter = useMemo(() => calculateSmsParts(campaignMessage), [campaignMessage]);
  const estimatedCredits = campaignRecipients.length * Math.max(0, smsCounter.parts);

  const handleSendCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignMessage.trim() || campaignRecipients.length === 0) return;

    setSendingCampaign(true);
    setCampaignSummary(null);

    const res = await sendSMSCampaign(
      {
        title:
          campaignTitle.trim() ||
          `${settings.collegeName || 'College'} Notice (${new Date().toLocaleDateString('en-GB')})`,
        message: campaignMessage.trim(),
        type: 'campaign',
        recipients: campaignRecipients.map((r) => ({ to: r.to, name: r.name })),
      },
      authToken
    );

    setSendingCampaign(false);
    setCampaignSummary({
      ok: res.ok,
      text: res.ok
        ? `Campaign completed${res.usedCampaignEndpoint ? ' via Campaign API' : ''}: ${res.sent} sent, ${res.failed} failed out of ${res.total}.`
        : res.error || `Campaign failed (${res.failed} failed).`,
    });
    void loadLogs();
  };

  // Filtered SMS Logs
  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logTypeFilter !== 'all' && entry.type !== logTypeFilter) return false;
      if (logStatusFilter !== 'all' && entry.status !== logStatusFilter) return false;
      if (!q) return true;
      return (
        entry.to.toLowerCase().includes(q) ||
        (entry.recipientName ?? '').toLowerCase().includes(q) ||
        entry.message.toLowerCase().includes(q) ||
        (entry.error ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logTypeFilter, logStatusFilter]);

  const logStats = useMemo(() => {
    let sent = 0;
    let failed = 0;
    for (const item of logs) {
      if (item.status === 'sent') sent += 1;
      else failed += 1;
    }
    return { total: logs.length, sent, failed };
  }, [logs]);

  const handleConfirmClearLogs = async () => {
    setClearingLogs(true);
    const res = await clearSmsLogs(authToken);
    setClearingLogs(false);
    setConfirmClearLogs(false);
    if (res.ok) {
      setLogs([]);
      emitAppToast('SMS history log cleared.', 'info');
    } else {
      emitAppToast(res.error || 'Could not clear SMS log.', 'error');
    }
  };

  const isGatewayReady = Boolean(savedConfig?.hasApiKey && savedConfig?.endpointUrl);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-600 p-6 text-white shadow-lg shadow-indigo-900/15">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
              <MessageSquareText className="h-6 w-6 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl font-bold tracking-tight">
                  SMS Gateway &amp; Alert Center
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                    isGatewayReady
                      ? 'bg-emerald-400/25 text-emerald-100 ring-1 ring-emerald-300/40'
                      : 'bg-amber-400/25 text-amber-100 ring-1 ring-amber-300/40'
                  }`}
                >
                  {isGatewayReady ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Gateway Ready
                    </>
                  ) : (
                    <>
                      <AlertCircle className="h-3.5 w-3.5" />
                      Setup Required
                    </>
                  )}
                </span>
              </div>
              <p className="mt-1 text-sm text-blue-100/90">
                Configure your SMS API securely, run bulk Bangla/English campaigns, automate late
                attendance &amp; fee due alerts, and track every delivery.
              </p>
            </div>
          </div>

          {/* Quick Auto Late SMS Switch */}
          <div className="flex items-center gap-3 rounded-xl bg-white/12 px-4 py-3 backdrop-blur-sm shrink-0">
            <div>
              <p className="text-xs font-bold text-white">Auto Late SMS</p>
              <p className="text-[11px] text-blue-100">
                {autoLateSmsEnabled ? 'Active on late saves' : 'Currently paused'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoLateSmsEnabled}
              aria-label="Toggle Auto Late Attendance SMS"
              onClick={() => void handleQuickToggleAutoLate()}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                autoLateSmsEnabled ? 'bg-emerald-400' : 'bg-white/30'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                  autoLateSmsEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          {(
            [
              { id: 'settings', label: 'SMS Settings', icon: Settings2 },
              { id: 'campaign', label: 'SMS Campaign', icon: Megaphone },
              { id: 'logs', label: `SMS Log (${logs.length})`, icon: History },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveSubTab(tab.id);
                  if (tab.id === 'logs') void loadLogs();
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Sent: {logStats.sent}
          </span>
          <span className="text-slate-300">|</span>
          <span className="inline-flex items-center gap-1 text-rose-600">
            <XCircle className="h-3.5 w-3.5" />
            Failed: {logStats.failed}
          </span>
        </div>
      </div>

      {/* ================================================================ */}
      {/* TAB 1: SMS SETTINGS & TEST SMS                                   */}
      {/* ================================================================ */}
      {activeSubTab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs xl:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Gateway API Configuration</h2>
                  <p className="text-xs text-slate-500">
                    Credentials are stored securely on the server (or via SMS_API_KEY env var) and
                    never exposed to browsers.
                  </p>
                </div>
              </div>
              {loadingConfig && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />}
            </div>

            {configError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{configError}</span>
              </div>
            )}

            {configNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{configNotice}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* API Key */}
              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    SMS API Key (gsk_live_...)
                  </label>
                  {savedConfig?.hasApiKey && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      Saved: {savedConfig.maskedApiKey}
                      {savedConfig.envOverrides.apiKey ? ' (from env)' : ''}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    value={apiKeyInput}
                    onChange={(e) => {
                      setApiKeyInput(e.target.value);
                      if (e.target.value) setClearSavedKey(false);
                    }}
                    autoComplete="new-password"
                    placeholder={
                      savedConfig?.hasApiKey
                        ? 'Leave blank to keep current saved API key, or paste a new key'
                        : 'Paste your SMS API Key (e.g. gsk_live_...)'
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 pr-20 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((p) => !p)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                    aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {savedConfig?.hasApiKey && !savedConfig.envOverrides.apiKey && (
                  <label className="mt-1.5 inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-rose-600">
                    <input
                      type="checkbox"
                      checked={clearSavedKey}
                      onChange={(e) => {
                        setClearSavedKey(e.target.checked);
                        if (e.target.checked) setApiKeyInput('');
                      }}
                      className="h-3.5 w-3.5 rounded border-rose-300 text-rose-600"
                    />
                    Remove saved API key on save
                  </label>
                )}
              </div>

              {/* Endpoint URL */}
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Send SMS API Endpoint URL *
                </label>
                <input
                  type="url"
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://giosms.com/v2/messages"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Pre-configured for <strong>GioSMS v2</strong> (<code className="font-mono">https://giosms.com/v2/messages</code>) using Bearer Token, <code className="font-mono">Idempotency-Key</code>, <code className="font-mono">messageCategory: transactional</code>, and <code className="font-mono">202 queued</code> responses.
                </p>
              </div>

              {/* Sender ID */}
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Approved Sender ID *{' '}
                  <span className="font-normal text-rose-600">(Required for GioSMS)</span>
                </label>
                <input
                  type="text"
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value)}
                  placeholder="Exact name from GioSMS 'Your senders'"
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 focus:bg-white focus:outline-none ${
                    endpointUrl.toLowerCase().includes('giosms.com') && !senderId.trim()
                      ? 'border-amber-400 bg-amber-50/50 focus:border-amber-500'
                      : 'border-slate-200 bg-slate-50 focus:border-indigo-500'
                  }`}
                />
                {endpointUrl.toLowerCase().includes('giosms.com') && !senderId.trim() && (
                  <p className="mt-1 text-[11px] font-medium text-amber-700">
                    Copy your exact approved Sender ID from GioSMS Dashboard → &ldquo;Your senders&rdquo; and paste it here (max 20 chars).
                  </p>
                )}
              </div>

              {/* Auth Mode */}
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  API Key Authentication Format
                </label>
                <select
                  value={authMode}
                  onChange={(e) => setAuthMode(e.target.value as SmsAuthMode)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                >
                  <option value="bearer">Authorization: Bearer &lt;API_KEY&gt;</option>
                  <option value="api_key">JSON Body api_key parameter</option>
                  <option value="both">Both Bearer Header &amp; api_key param</option>
                </select>
              </div>

              {/* Optional Campaign Endpoint */}
              <div className="md:col-span-2">
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Campaign Endpoint URL (Optional — uses Create Campaign permission)
                </label>
                <input
                  type="url"
                  value={campaignEndpointUrl}
                  onChange={(e) => setCampaignEndpointUrl(e.target.value)}
                  placeholder="https://your-sms-provider.com/api/v1/campaigns"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  If left blank, campaigns send cleanly in sequence through your Send SMS Endpoint
                  URL above.
                </p>
              </div>
            </div>

            {/* Templates Section */}
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">Automated SMS Templates</h3>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Late Attendance Template
                  </label>
                  <textarea
                    rows={3}
                    value={lateTemplate}
                    onChange={(e) => setLateTemplate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-amber-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variables: <code className="font-mono">[Student Name]</code>,{' '}
                    <code className="font-mono">[ID]</code>,{' '}
                    <code className="font-mono">[Date]</code>
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Fee Due Reminder Template
                  </label>
                  <textarea
                    rows={3}
                    value={dueTemplate}
                    onChange={(e) => setDueTemplate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variables: <code className="font-mono">[Student Name]</code>,{' '}
                    <code className="font-mono">[Due Amount]</code>
                  </p>
                </div>
              </div>

              {/* Auto Late SMS Switch inside Settings */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                    <Clock className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-amber-950">
                      Auto-Send SMS When Student Marked &ldquo;Late&rdquo;
                    </p>
                    <p className="text-[11px] text-amber-800">
                      Automatically notifies the guardian phone whenever attendance is saved as
                      Late.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoLateSmsEnabled}
                  onClick={() => setAutoLateSmsEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    autoLateSmsEnabled ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      autoLateSmsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <span className="text-[11px] text-slate-500">
                {savedConfig?.updatedAt
                  ? `Last updated: ${formatDateTime(savedConfig.updatedAt)}`
                  : 'Not saved yet'}
              </span>
              <button
                type="submit"
                disabled={savingConfig}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-all hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60"
              >
                {savingConfig ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save SMS Settings
              </button>
            </div>
          </form>

          {/* Right Column: Send Test SMS */}
          <div className="space-y-5 xl:col-span-4">
            <form
              onSubmit={handleSendTestSms}
              className="space-y-4 rounded-2xl border border-sky-200 bg-gradient-to-b from-sky-50/70 to-white p-6 shadow-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-600 text-white">
                  <Send className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-bold text-slate-900">Send Test SMS</h2>
                  <p className="text-xs text-slate-500">Verify your API key &amp; endpoint live</p>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Test Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="01XXXXXXXXX or +8801XXXXXXXXX"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">Test Message *</label>
                <textarea
                  required
                  rows={3}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-sky-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {calculateSmsParts(testMessage).chars} chars ·{' '}
                  {calculateSmsParts(testMessage).parts} SMS (
                  {calculateSmsParts(testMessage).encodingLabel})
                </p>
              </div>

              {testResult && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                    testResult.ok
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {testResult.text}
                </div>
              )}

              <button
                type="submit"
                disabled={sendingTest || !testPhone.trim() || !testMessage.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-sky-700 disabled:bg-slate-300"
              >
                {sendingTest ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send Test SMS
              </button>
            </form>

            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 text-xs text-indigo-950 space-y-2">
              <p className="flex items-center gap-1.5 font-bold text-indigo-900">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                Built-In Security &amp; Reliability
              </p>
              <ul className="list-disc space-y-1.5 pl-4 text-indigo-900/85">
                <li>Your API key stays safely on the server and is never placed in browser storage.</li>
                <li>All SMS requests route through the built-in server proxy to avoid CORS issues.</li>
                <li>Supports both Bearer Token and api_key formats for SMS providers.</li>
                <li>Every Late, Due, Campaign, and Test SMS is recorded in the SMS Log tab.</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 2: CUSTOM SMS CAMPAIGN                                       */}
      {/* ================================================================ */}
      {activeSubTab === 'campaign' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <form
            onSubmit={handleSendCampaign}
            className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs xl:col-span-8"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                <Megaphone className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-bold text-slate-900">Compose Custom SMS Campaign</h2>
                <p className="text-xs text-slate-500">
                  Target students by group, due balance, class, or paste custom numbers
                </p>
              </div>
            </div>

            {/* Audience Filter Buttons */}
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-slate-700">Select Recipients</label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(
                  [
                    { id: 'all', label: 'All Students' },
                    { id: 'class', label: 'Specific Class' },
                    { id: 'due', label: 'Due Students Only' },
                    { id: 'custom', label: 'Custom Numbers' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAudience(opt.id)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition-all ${
                      audience === opt.id
                        ? 'border-indigo-500 bg-indigo-600 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {audience === 'class' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Select Class / Batch
                </label>
                <select
                  value={campaignClassId}
                  onChange={(e) => setCampaignClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none sm:max-w-sm"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {audience === 'custom' && (
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Custom Phone Numbers (comma, semicolon, or new line separated)
                </label>
                <textarea
                  rows={3}
                  value={customNumbersText}
                  onChange={(e) => setCustomNumbersText(e.target.value)}
                  placeholder={'017XXXXXXXX\n018XXXXXXXX, 019XXXXXXXX'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Campaign Name / Title (Optional)
              </label>
              <input
                type="text"
                value={campaignTitle}
                onChange={(e) => setCampaignTitle(e.target.value)}
                placeholder="e.g. Exam Schedule Notice — December 2026"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            {/* Message Box + Live Bangla/English Counter */}
            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">SMS Message *</label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setCampaignMessage(
                        `Dear Guardian, classes will remain closed tomorrow. - ${settings.collegeName}`
                      )
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    + Holiday EN
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCampaignMessage(
                        `সম্মানিত অভিভাবক, আগামীকাল কলেজের সকল ক্লাস বন্ধ থাকবে। - ${settings.collegeName}`
                      )
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    + ছুটি BN
                  </button>
                </div>
              </div>

              <textarea
                required
                rows={5}
                maxLength={1000}
                value={campaignMessage}
                onChange={(e) => setCampaignMessage(e.target.value)}
                placeholder="Write your notice in English (160 chars = 1 SMS) or বাংলা (70 chars = 1 SMS)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />

              {/* Live Character & Segment Meter */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span
                    className={`rounded-md px-2 py-0.5 font-bold ${
                      smsCounter.isUnicode
                        ? 'bg-violet-100 text-violet-800'
                        : 'bg-sky-100 text-sky-800'
                    }`}
                  >
                    {smsCounter.encodingLabel}
                  </span>
                  <span className="font-mono font-bold text-slate-800 tabular-nums">
                    {smsCounter.chars} chars
                  </span>
                  <span className="text-slate-500">
                    ({smsCounter.singleLimit} chars = 1 SMS)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono font-bold tabular-nums">
                  <span className="text-indigo-700">
                    {smsCounter.parts} SMS / person
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="text-emerald-700">
                    Est. {estimatedCredits} total SMS
                  </span>
                </div>
              </div>
            </div>

            {campaignSummary && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
                  campaignSummary.ok
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {campaignSummary.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">
                Recipients matched:{' '}
                <strong className="font-mono text-slate-900">{campaignRecipients.length}</strong>
              </p>
              <button
                type="submit"
                disabled={
                  sendingCampaign || !campaignMessage.trim() || campaignRecipients.length === 0
                }
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-all hover:from-violet-700 hover:to-indigo-700 disabled:from-slate-300 disabled:to-slate-300"
              >
                {sendingCampaign ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send Campaign ({campaignRecipients.length})
              </button>
            </div>
          </form>

          {/* Right Column: Recipient Preview */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs xl:col-span-4 flex flex-col">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Recipient Preview ({campaignRecipients.length})
                </h3>
              </div>
              {savedConfig?.campaignEndpointUrl && (
                <span className="rounded bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                  Campaign API
                </span>
              )}
            </div>

            {campaignRecipients.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No valid phone numbers matched for this filter.
              </div>
            ) : (
              <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto pr-1">
                {campaignRecipients.slice(0, 80).map((r) => (
                  <div key={r.to} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {r.name || 'Recipient'}
                      </p>
                      {r.subtitle && (
                        <p className="truncate text-[11px] text-slate-500">{r.subtitle}</p>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-medium text-slate-700">
                      {r.to}
                    </span>
                  </div>
                ))}
                {campaignRecipients.length > 80 && (
                  <p className="pt-3 text-center text-[11px] font-semibold text-slate-500">
                    + {campaignRecipients.length - 80} more recipient(s)
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 3: SMS LOG                                                   */}
      {/* ================================================================ */}
      {activeSubTab === 'logs' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder="Search phone, student, or message..."
                  className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <select
                value={logTypeFilter}
                onChange={(e) => setLogTypeFilter(e.target.value as 'all' | SmsLogType)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Types</option>
                <option value="late">Late Attendance</option>
                <option value="due">Fee Due</option>
                <option value="campaign">Campaign</option>
                <option value="test">Test SMS</option>
              </select>

              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value as 'all' | SmsLogStatus)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
              >
                <option value="all">All Status</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadLogs()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingLogs ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              {logs.length > 0 && !confirmClearLogs && (
                <button
                  type="button"
                  onClick={() => setConfirmClearLogs(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear Log
                </button>
              )}
              {confirmClearLogs && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={clearingLogs}
                    onClick={() => void handleConfirmClearLogs()}
                    className="rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700"
                  >
                    {clearingLogs ? 'Clearing...' : 'Confirm Clear'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearLogs(false)}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                  <tr>
                    <th className="px-4 py-3.5 whitespace-nowrap">Date / Time</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Phone Number</th>
                    <th className="px-4 py-3.5 min-w-[260px]">Message</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Type</th>
                    <th className="px-4 py-3.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-6 py-12 text-center">
                        <History className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="mt-2 text-sm font-semibold text-slate-700">
                          No SMS history entries found
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Sent and failed messages from Test SMS, Late Attendance, Fee Due alerts,
                          and Campaigns appear here.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                          {formatDateTime(entry.createdAt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-mono text-xs font-bold text-slate-900">{entry.to}</p>
                          {entry.recipientName && (
                            <p className="text-[11px] text-slate-500">{entry.recipientName}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-xs leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                            {entry.message}
                          </p>
                          {entry.error && (
                            <p className="mt-1 text-[11px] font-medium text-rose-600">
                              Error: {entry.error}
                            </p>
                          )}
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {entry.parts} SMS part{entry.parts === 1 ? '' : 's'}
                            {entry.httpStatus ? ` · HTTP ${entry.httpStatus}` : ''}
                            {entry.providerResponse && entry.status === 'sent'
                              ? ` · ${entry.providerResponse}`
                              : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                              LOG_TYPE_STYLES[entry.type]
                            }`}
                          >
                            {LOG_TYPE_LABELS[entry.type]}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {entry.status === 'sent' ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Sent
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                              <XCircle className="h-3.5 w-3.5" />
                              Failed
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
