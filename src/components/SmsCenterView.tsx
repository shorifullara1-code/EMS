import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Database,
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
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  CollegeClass,
  CollegeSettings,
  SmsAuthMode,
  SmsBalanceInfo,
  SmsConfigPublic,
  SmsLogEntry,
  SmsLogStatus,
  SmsLogType,
  SmsSenderOption,
  Student,
} from '../types/college';
import {
  DEFAULT_ABSENT_SMS_TEMPLATE,
  DEFAULT_ADMISSION_SMS_TEMPLATE,
  DEFAULT_DUE_SMS_TEMPLATE,
  DEFAULT_FEE_PAID_SMS_TEMPLATE,
  DEFAULT_LATE_SMS_TEMPLATE,
  appendSmsFooter,
  calculateSmsParts,
  clearSmsLogs,
  emitAppToast,
  fetchSmsBalance,
  fetchSmsConfig,
  fetchSmsLogs,
  fetchSmsSenders,
  formatAbsentSmsMessage,
  formatAdmissionSmsMessage,
  formatBdDateTime,
  formatCurrentTime12h,
  formatCutoffTime12h,
  formatDueSmsMessage,
  formatFeePaidSmsMessage,
  formatLateSmsMessage,
  getBdNow,
  getBdTodayIsoDate,
  getStudentPreferredPhone,
  saveSmsConfig,
  sendSMS,
  sendSMSCampaign,
} from '../utils/smsService';

const CLOUDWAVE_SEND_URL = 'https://sms.cloudwavebd.com/api/send';

const SMS_CONFIG_SQL_MIGRATION = `ALTER TABLE public.college_settings
  ADD COLUMN IF NOT EXISTS sms_settings_json JSONB NOT NULL DEFAULT '{}'::JSONB;

CREATE TABLE IF NOT EXISTS public.sms_gateway_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  logs_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.sms_gateway_config ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role only sms gateway config" ON public.sms_gateway_config;
CREATE POLICY "Service role only sms gateway config" ON public.sms_gateway_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);
GRANT ALL ON public.sms_gateway_config TO service_role;`;

function isCloudWaveUrl(rawUrl: string): boolean {
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    return host === 'sms.cloudwavebd.com' || host.endsWith('.cloudwavebd.com');
  } catch {
    return rawUrl.toLowerCase().includes('cloudwavebd.com');
  }
}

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
  absent: 'bg-rose-100 text-rose-800 border-rose-200',
  due: 'bg-orange-100 text-orange-800 border-orange-200',
  fee: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  admission: 'bg-teal-100 text-teal-800 border-teal-200',
  certificate: 'bg-violet-100 text-violet-800 border-violet-200',
  campaign: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  test: 'bg-sky-100 text-sky-800 border-sky-200',
};

const LOG_TYPE_LABELS: Record<SmsLogType, string> = {
  late: 'Late',
  absent: 'Absent',
  due: 'Due',
  fee: 'Fee Paid',
  admission: 'Admission',
  certificate: 'Certificate',
  campaign: 'Campaign',
  test: 'Test',
};

function formatDateTime(iso: string): string {
  return formatBdDateTime(iso);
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
  const [copiedSmsSql, setCopiedSmsSql] = useState(false);
  const configRequestSeqRef = useRef(0);

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [editingApiKey, setEditingApiKey] = useState(false);
  const [clearSavedKey, setClearSavedKey] = useState(false);
  const [apiSecretInput, setApiSecretInput] = useState('');
  const [showApiSecret, setShowApiSecret] = useState(false);
  const [editingApiSecret, setEditingApiSecret] = useState(false);
  const [clearSavedSecret, setClearSavedSecret] = useState(false);
  const [senderId, setSenderId] = useState('');
  const [endpointUrl, setEndpointUrl] = useState(CLOUDWAVE_SEND_URL);
  const [campaignEndpointUrl, setCampaignEndpointUrl] = useState('');
  const [authMode, setAuthMode] = useState<SmsAuthMode>('bearer');
  const [autoLateSmsEnabled, setAutoLateSmsEnabled] = useState(true);
  const [autoAbsentSmsEnabled, setAutoAbsentSmsEnabled] = useState(true);
  const [autoFeePaidSmsEnabled, setAutoFeePaidSmsEnabled] = useState(true);
  const [autoAdmissionSmsEnabled, setAutoAdmissionSmsEnabled] = useState(true);
  const [lateTemplate, setLateTemplate] = useState(DEFAULT_LATE_SMS_TEMPLATE);
  const [absentTemplate, setAbsentTemplate] = useState(DEFAULT_ABSENT_SMS_TEMPLATE);
  const [dueTemplate, setDueTemplate] = useState(DEFAULT_DUE_SMS_TEMPLATE);
  const [feePaidTemplate, setFeePaidTemplate] = useState(DEFAULT_FEE_PAID_SMS_TEMPLATE);
  const [admissionTemplate, setAdmissionTemplate] = useState(DEFAULT_ADMISSION_SMS_TEMPLATE);
  const [smsFooter, setSmsFooter] = useState('');
  const [lateEntryCutoffTime, setLateEntryCutoffTime] = useState('');
  const [bdClockTick, setBdClockTick] = useState(() => Date.now());
  const [previewTemplateType, setPreviewTemplateType] = useState<
    'late' | 'absent' | 'due' | 'fee' | 'admission'
  >('late');

  // CloudWave BD Account Balance & Senders State
  const [balanceInfo, setBalanceInfo] = useState<SmsBalanceInfo | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [senderOptions, setSenderOptions] = useState<SmsSenderOption[]>([]);
  const [defaultSenderFromApi, setDefaultSenderFromApi] = useState('');
  const [loadingSenders, setLoadingSenders] = useState(false);
  const [sendersError, setSendersError] = useState('');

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

  const applyConfigToForm = useCallback((cfg: SmsConfigPublic, clearSecretInputs = false) => {
    setSavedConfig(cfg);
    setSenderId(cfg.senderId || '');
    setEndpointUrl(cfg.endpointUrl || CLOUDWAVE_SEND_URL);
    setCampaignEndpointUrl(
      isCloudWaveUrl(cfg.endpointUrl || CLOUDWAVE_SEND_URL) ? '' : cfg.campaignEndpointUrl || ''
    );
    setAuthMode(cfg.authMode || 'bearer');
    setAutoLateSmsEnabled(
      typeof cfg.autoLateSmsEnabled === 'boolean' ? cfg.autoLateSmsEnabled : true
    );
    setAutoAbsentSmsEnabled(
      typeof cfg.autoAbsentSmsEnabled === 'boolean' ? cfg.autoAbsentSmsEnabled : true
    );
    setAutoFeePaidSmsEnabled(
      typeof cfg.autoFeePaidSmsEnabled === 'boolean' ? cfg.autoFeePaidSmsEnabled : true
    );
    setAutoAdmissionSmsEnabled(
      typeof cfg.autoAdmissionSmsEnabled === 'boolean' ? cfg.autoAdmissionSmsEnabled : true
    );
    setLateTemplate(cfg.lateTemplate || DEFAULT_LATE_SMS_TEMPLATE);
    setAbsentTemplate(cfg.absentTemplate || DEFAULT_ABSENT_SMS_TEMPLATE);
    setDueTemplate(cfg.dueTemplate || DEFAULT_DUE_SMS_TEMPLATE);
    setFeePaidTemplate(cfg.feePaidTemplate || DEFAULT_FEE_PAID_SMS_TEMPLATE);
    setAdmissionTemplate(cfg.admissionTemplate || DEFAULT_ADMISSION_SMS_TEMPLATE);
    setSmsFooter(cfg.smsFooter || '');
    setLateEntryCutoffTime(cfg.lateEntryCutoffTime || '');
    if (clearSecretInputs) {
      setApiKeyInput('');
      setEditingApiKey(false);
      setClearSavedKey(false);
      setApiSecretInput('');
      setEditingApiSecret(false);
      setClearSavedSecret(false);
    }
  }, []);

  const loadBalance = useCallback(
    async (silent = true) => {
      setLoadingBalance(true);
      const res = await fetchSmsBalance(authToken);
      setLoadingBalance(false);
      setBalanceInfo(res);
      if (!silent) {
        if (res.ok) {
          emitAppToast(
            `Wallet balance: ${Number(res.balance ?? 0).toFixed(2)} ${res.currency || 'BDT'}`,
            'success'
          );
        } else {
          emitAppToast(res.error || 'Could not fetch balance.', 'error');
        }
      }
    },
    [authToken]
  );

  const loadSenders = useCallback(async () => {
    setLoadingSenders(true);
    setSendersError('');
    const res = await fetchSmsSenders(authToken);
    setLoadingSenders(false);
    if (!res.ok) {
      setSendersError(res.error || 'Could not load Sender IDs.');
      emitAppToast(res.error || 'Could not load Sender IDs.', 'error');
      return;
    }
    setSenderOptions(res.senders);
    setDefaultSenderFromApi(res.default_sender || '');
    emitAppToast(
      res.senders.length > 0
        ? `Loaded ${res.senders.length} approved Sender ID(s) from CloudWave BD.`
        : 'Connected! No extra Sender IDs listed — leave blank to use default.',
      'success'
    );
  }, [authToken]);

  const loadConfig = useCallback(async (forceRefresh = false) => {
    const reqId = ++configRequestSeqRef.current;
    setLoadingConfig(true);
    setConfigError('');
    const res = await fetchSmsConfig(authToken, forceRefresh);
    if (reqId !== configRequestSeqRef.current) return;
    setLoadingConfig(false);
    if (res.ok) {
      applyConfigToForm(res.config);
      if (res.config.hasApiKey && res.config.hasApiSecret && isCloudWaveUrl(res.config.endpointUrl)) {
        void loadBalance(true);
      }
    } else {
      setConfigError(res.error);
    }
  }, [authToken, applyConfigToForm, loadBalance]);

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

  useEffect(() => {
    const id = window.setInterval(() => setBdClockTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigError('');
    setConfigNotice('');

    const res = await saveSmsConfig(
      {
        apiKey: apiKeyInput.trim() || undefined,
        clearApiKey: clearSavedKey || undefined,
        apiSecret: apiSecretInput.trim() || undefined,
        clearApiSecret: clearSavedSecret || undefined,
        senderId: senderId.trim(),
        endpointUrl: endpointUrl.trim() || CLOUDWAVE_SEND_URL,
        campaignEndpointUrl: isCloudWaveUrl(endpointUrl.trim() || CLOUDWAVE_SEND_URL)
          ? ''
          : campaignEndpointUrl.trim(),
        authMode,
        autoLateSmsEnabled,
        autoAbsentSmsEnabled,
        autoFeePaidSmsEnabled,
        autoAdmissionSmsEnabled,
        lateTemplate: lateTemplate.trim() || DEFAULT_LATE_SMS_TEMPLATE,
        absentTemplate: absentTemplate.trim() || DEFAULT_ABSENT_SMS_TEMPLATE,
        dueTemplate: dueTemplate.trim() || DEFAULT_DUE_SMS_TEMPLATE,
        feePaidTemplate: feePaidTemplate.trim() || DEFAULT_FEE_PAID_SMS_TEMPLATE,
        admissionTemplate: admissionTemplate.trim() || DEFAULT_ADMISSION_SMS_TEMPLATE,
        smsFooter: smsFooter.trim(),
        lateEntryCutoffTime: lateEntryCutoffTime.trim(),
      },
      authToken
    );

    setSavingConfig(false);
    if (!res.ok) {
      setConfigError(res.error);
      emitAppToast(res.error, 'error');
      return;
    }

    configRequestSeqRef.current += 1;
    applyConfigToForm(res.config, true);
    const savedMsg =
      res.config.persistenceMode === 'supabase'
        ? 'SMS API Key, Secret, Late Entry Cutoff Time, Templates & Footer are encrypted and saved permanently in Supabase for all devices.'
        : res.config.persistenceMode === 'env'
        ? res.config.settingsSyncedToDb
          ? 'SMS settings saved permanently in Supabase (API Key & Secret are backed by Server Secrets across all devices).'
          : 'SMS settings saved (API Key & Secret are backed by Server Secrets).'
        : res.config.settingsSyncedToDb
        ? `Late Entry Cutoff Time, Footer & Templates are synced permanently in Supabase across all devices. API Key & Secret are NOT saved in the database yet${res.config.supabaseError ? ` (${res.config.supabaseError})` : ''} — follow the amber box below.`
        : `Saved temporarily on this server only${res.config.supabaseError ? ` (${res.config.supabaseError})` : ''} — follow the amber box below so settings sync across all devices.`;
    setConfigNotice(savedMsg);
    emitAppToast(
      res.config.persistenceMode === 'temporary'
        ? res.config.settingsSyncedToDb
          ? 'Cutoff time & templates synced to DB. Add Secrets or Service Role for API Key.'
          : 'Saved temporarily — add Secrets or run the Supabase SQL for permanent sync.'
        : 'SMS settings saved permanently across all devices.',
      res.config.persistenceMode === 'temporary' ? 'info' : 'success'
    );
    onSmsStatusChanged?.();

    if (res.config.hasApiKey && res.config.hasApiSecret && isCloudWaveUrl(res.config.endpointUrl)) {
      void loadBalance(true);
    } else {
      setBalanceInfo(null);
    }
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
        ? res.providerResponse
          ? `Accepted! ${res.providerResponse}`
          : `Test SMS accepted and logged (${res.status ? `HTTP ${res.status}` : 'OK'}).`
        : res.error || 'Test SMS failed.',
    });
    void loadLogs();
    if (res.ok && savedConfig && isCloudWaveUrl(savedConfig.endpointUrl)) {
      void loadBalance(true);
    }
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

  const effectiveCampaignFooter = (savedConfig?.smsFooter ?? smsFooter).trim();
  const campaignFinalText = useMemo(
    () => appendSmsFooter(campaignMessage, effectiveCampaignFooter),
    [campaignMessage, effectiveCampaignFooter]
  );
  const smsCounter = useMemo(() => calculateSmsParts(campaignFinalText), [campaignFinalText]);
  const estimatedCredits = campaignRecipients.length * Math.max(0, smsCounter.parts);

  const hasUnsavedTemplateChanges = useMemo(() => {
    if (!savedConfig) return false;
    return (
      smsFooter.trim() !== (savedConfig.smsFooter || '').trim() ||
      lateEntryCutoffTime.trim() !== (savedConfig.lateEntryCutoffTime || '').trim() ||
      (lateTemplate.trim() || DEFAULT_LATE_SMS_TEMPLATE) !==
        (savedConfig.lateTemplate || DEFAULT_LATE_SMS_TEMPLATE).trim() ||
      (absentTemplate.trim() || DEFAULT_ABSENT_SMS_TEMPLATE) !==
        (savedConfig.absentTemplate || DEFAULT_ABSENT_SMS_TEMPLATE).trim() ||
      (dueTemplate.trim() || DEFAULT_DUE_SMS_TEMPLATE) !==
        (savedConfig.dueTemplate || DEFAULT_DUE_SMS_TEMPLATE).trim() ||
      (feePaidTemplate.trim() || DEFAULT_FEE_PAID_SMS_TEMPLATE) !==
        (savedConfig.feePaidTemplate || DEFAULT_FEE_PAID_SMS_TEMPLATE).trim() ||
      (admissionTemplate.trim() || DEFAULT_ADMISSION_SMS_TEMPLATE) !==
        (savedConfig.admissionTemplate || DEFAULT_ADMISSION_SMS_TEMPLATE).trim() ||
      autoLateSmsEnabled !==
        (typeof savedConfig.autoLateSmsEnabled === 'boolean'
          ? savedConfig.autoLateSmsEnabled
          : true) ||
      autoAbsentSmsEnabled !==
        (typeof savedConfig.autoAbsentSmsEnabled === 'boolean'
          ? savedConfig.autoAbsentSmsEnabled
          : true) ||
      autoFeePaidSmsEnabled !==
        (typeof savedConfig.autoFeePaidSmsEnabled === 'boolean'
          ? savedConfig.autoFeePaidSmsEnabled
          : true) ||
      autoAdmissionSmsEnabled !==
        (typeof savedConfig.autoAdmissionSmsEnabled === 'boolean'
          ? savedConfig.autoAdmissionSmsEnabled
          : true)
    );
  }, [
    savedConfig,
    smsFooter,
    lateEntryCutoffTime,
    lateTemplate,
    absentTemplate,
    dueTemplate,
    feePaidTemplate,
    admissionTemplate,
    autoLateSmsEnabled,
    autoAbsentSmsEnabled,
    autoFeePaidSmsEnabled,
    autoAdmissionSmsEnabled,
  ]);

  const templatePreviewText = useMemo(() => {
    const sampleStudent = {
      name: 'Rahim Ahmed',
      studentCode: 'STD-101',
      rollNo: 1,
    };
    const today = getBdTodayIsoDate();
    const nowTime = formatCurrentTime12h();
    const schoolName = smsFooter.trim() || settings.collegeName || 'Holy Child School';
    let base = '';
    if (previewTemplateType === 'late') {
      base = formatLateSmsMessage(lateTemplate, sampleStudent, today, schoolName, nowTime);
    } else if (previewTemplateType === 'absent') {
      base = formatAbsentSmsMessage(absentTemplate, sampleStudent, today, schoolName, nowTime);
    } else if (previewTemplateType === 'due') {
      base = formatDueSmsMessage(dueTemplate, sampleStudent, 1500, schoolName);
    } else if (previewTemplateType === 'admission') {
      base = formatAdmissionSmsMessage(admissionTemplate, {
        studentName: sampleStudent.name,
        guardianName: 'Karim Ahmed',
        applyingClass: 'Class 6',
        refId: 'A4F912',
        dateStr: today,
        timeStr: nowTime,
        schoolName,
      });
    } else {
      base = formatFeePaidSmsMessage(feePaidTemplate, sampleStudent, {
        paidAmount: 2000,
        remainingDue: 500,
        receiptNo: 'RCP-1042',
        dateStr: today,
        timeStr: nowTime,
        schoolName,
      });
    }
    return appendSmsFooter(base, smsFooter);
  }, [
    previewTemplateType,
    lateTemplate,
    absentTemplate,
    dueTemplate,
    feePaidTemplate,
    admissionTemplate,
    smsFooter,
    settings.collegeName,
  ]);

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
    if (res.ok && savedConfig && isCloudWaveUrl(savedConfig.endpointUrl)) {
      void loadBalance(true);
    }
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

  const isCloudWaveActive = isCloudWaveUrl(endpointUrl || CLOUDWAVE_SEND_URL);
  const isSavedCloudWave = Boolean(savedConfig?.endpointUrl && isCloudWaveUrl(savedConfig.endpointUrl));
  const isGatewayReady = Boolean(
    savedConfig?.hasApiKey &&
      savedConfig?.endpointUrl &&
      (!isSavedCloudWave || savedConfig?.hasApiSecret)
  );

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
                      {isSavedCloudWave ? 'CloudWave BD Ready' : 'Gateway Ready'}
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
                Configure your CloudWave BD SMS API securely, run bulk Bangla/English campaigns,
                automate late attendance &amp; fee due alerts, and track every delivery.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {/* Live Wallet Balance Pill */}
            {isGatewayReady && isSavedCloudWave && (
              <div className="flex items-center gap-2.5 rounded-xl bg-white/12 px-4 py-2.5 backdrop-blur-sm">
                <Wallet className="h-4 w-4 text-cyan-200 shrink-0" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-blue-100">
                    SMS Balance
                  </p>
                  <p className="font-mono text-sm font-bold text-white tabular-nums">
                    {loadingBalance
                      ? '...'
                      : balanceInfo?.ok
                      ? `${Number(balanceInfo.balance ?? 0).toFixed(2)} ${balanceInfo.currency || 'BDT'}`
                      : 'Check Balance'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadBalance(false)}
                  disabled={loadingBalance}
                  title="Refresh CloudWave BD wallet balance"
                  className="ml-1 rounded-lg p-1.5 text-blue-100 hover:bg-white/15 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingBalance ? 'animate-spin' : ''}`} />
                </button>
              </div>
            )}

            {/* Quick Auto Late SMS Switch */}
            <div className="flex items-center gap-3 rounded-xl bg-white/12 px-4 py-3 backdrop-blur-sm">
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
                  if (tab.id === 'settings') void loadConfig(true);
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
              <button
                type="button"
                onClick={() => void loadConfig(true)}
                disabled={loadingConfig}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingConfig ? 'animate-spin' : ''}`} />
                {loadingConfig ? 'Checking DB...' : 'Refresh DB Status'}
              </button>
            </div>

            {configError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{configError}</span>
              </div>
            )}

            {configNotice && (
              <div
                className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
                  savedConfig?.persistenceMode === 'temporary'
                    ? 'border-amber-300 bg-amber-50 text-amber-900'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {savedConfig?.persistenceMode === 'temporary' ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                )}
                <span>{configNotice}</span>
              </div>
            )}

            {savedConfig?.hasEncryptionMismatch && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-bold">Saved API Key could not be decrypted on this server</p>
                  <p className="mt-0.5 text-[11px] text-rose-800">
                    The server encryption key changed between environments. Re-enter and click Save
                    once, or set a fixed <code className="font-mono font-semibold">SMS_ENCRYPTION_KEY</code>{' '}
                    (or <code className="font-mono font-semibold">SMS_API_KEY</code> +{' '}
                    <code className="font-mono font-semibold">SMS_API_SECRET</code>) in{' '}
                    <strong>Settings → Secrets</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Persistence Status Banner */}
            {savedConfig && savedConfig.persistenceMode === 'env' && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p className="font-bold">Permanently saved in Server Secrets</p>
                  <p className="mt-0.5 text-[11px] text-emerald-800">
                    Your <code className="font-mono">SMS_API_KEY</code> and{' '}
                    <code className="font-mono">SMS_API_SECRET</code> are stored in environment
                    secrets and will never reset on page refresh or server restart.
                  </p>
                </div>
              </div>
            )}

            {savedConfig &&
              savedConfig.persistenceMode === 'supabase' &&
              savedConfig.hasApiKey &&
              (!isSavedCloudWave || savedConfig.hasApiSecret) && (
                <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="font-bold">Permanently saved in Supabase (Encrypted)</p>
                    <p className="mt-0.5 text-[11px] text-emerald-800">
                      Your API key, secret, templates, footer, and logs are encrypted and saved in
                      Supabase so they stay intact across refreshes, restarts, and all devices.
                      (Password fields stay blank after refresh for security.)
                    </p>
                  </div>
                </div>
              )}

            {savedConfig &&
              savedConfig.persistenceMode === 'supabase' &&
              !savedConfig.hasEncryptionMismatch &&
              (!savedConfig.hasApiKey || (isSavedCloudWave && !savedConfig.hasApiSecret)) && (
                <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/90 px-4 py-3 text-xs text-sky-950">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                  <div>
                    <p className="font-bold">
                      Supabase connected — API Key &amp; Secret not saved in the database yet
                    </p>
                    <p className="mt-0.5 text-[11px] text-sky-900">
                      Your Service Role key and <code className="font-mono">sms_gateway_config</code>{' '}
                      table are ready. Paste your{' '}
                      {isSavedCloudWave ? 'API Key & API Secret' : 'API Key'} below and click{' '}
                      <strong>Save SMS Settings</strong> once so every device sees it.
                    </p>
                  </div>
                </div>
              )}

            {savedConfig && savedConfig.persistenceMode === 'temporary' && (
              <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/90 px-4 py-3.5 text-xs text-amber-950">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      API Key &amp; Secret are NOT saved in the database yet (other devices won&apos;t
                      see them)
                    </p>
                    <p className="text-[11px] font-semibold text-amber-900">
                      Server Secrets: SMS_API_KEY ({savedConfig.envApiKeySet ? 'Detected' : 'Missing'}) · SMS_API_SECRET ({savedConfig.envApiSecretSet ? 'Detected' : 'Missing'})
                    </p>
                    <p className="text-[11px] font-semibold text-amber-900">
                      Service Role: {savedConfig.hasServiceRole ? 'Detected' : 'Missing'} · Table:{' '}
                      {savedConfig.supabaseNeedsSql
                        ? 'Missing SQL'
                        : savedConfig.supabaseReady
                        ? 'Ready'
                        : savedConfig.hasServiceRole
                        ? savedConfig.supabaseError
                          ? 'Error'
                          : 'Not verified yet'
                        : 'Waiting for Service Role'}
                    </p>
                    <p className="text-[11px] leading-relaxed text-amber-900">
                      {savedConfig.settingsSyncedToDb
                        ? 'Good news: your Late Entry Cutoff Time, SMS Footer, and Templates ARE synced to Supabase across all devices. For your API Key & Secret to sync on every device and restart:'
                        : 'To keep your API Key, Secret, and Late Entry Cutoff Time saved permanently across every device and restart:'}
                    </p>
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-900">
                      <li>
                        <strong>Fastest (Recommended):</strong> Add{' '}
                        <code className="font-mono font-semibold">SMS_API_KEY</code> and{' '}
                        <code className="font-mono font-semibold">SMS_API_SECRET</code> in{' '}
                        <strong>Settings → Secrets</strong>.
                      </li>
                      <li>
                        <strong>Or save from this Dashboard:</strong>{' '}
                        {savedConfig.supabaseNeedsSql
                          ? 'Run the SQL below once in Supabase SQL Editor to enable encrypted database storage.'
                          : savedConfig.hasServiceRole
                          ? 'Create the private sms_gateway_config table in Supabase SQL Editor below.'
                          : 'Set SUPABASE_SERVICE_ROLE_KEY in Settings → Secrets and run the SQL below in Supabase.'}
                      </li>
                      {savedConfig.supabaseError && (
                        <li className="text-rose-700">
                          <strong>Database message:</strong> {savedConfig.supabaseError}
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
                <div className="rounded-lg border border-amber-200 bg-white/90 p-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800">
                      Supabase SQL (One-Time Setup)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(SMS_CONFIG_SQL_MIGRATION);
                        setCopiedSmsSql(true);
                        emitAppToast('SQL copied! Paste it into Supabase SQL Editor.', 'success');
                        window.setTimeout(() => setCopiedSmsSql(false), 2500);
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <Copy className="h-3 w-3" />
                      {copiedSmsSql ? 'Copied!' : 'Copy SQL'}
                    </button>
                  </div>
                  <pre className="overflow-x-auto font-mono text-[10px] leading-relaxed text-slate-800">
                    {SMS_CONFIG_SQL_MIGRATION}
                  </pre>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Unsaved Key/Secret Warning Bar */}
              {(apiKeyInput.trim().length > 0 || apiSecretInput.trim().length > 0 || clearSavedKey || clearSavedSecret) && (
                <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                    Unsaved API credential change — click Save Now before leaving this page.
                  </span>
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 disabled:opacity-60"
                  >
                    {savingConfig ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Now
                  </button>
                </div>
              )}

              {/* API Key */}
              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    SMS API Key (cw_...) *
                  </label>
                  {savedConfig?.hasApiKey && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      Active: {savedConfig.maskedApiKey}
                      {savedConfig.envOverrides.apiKey ? ' (from env)' : ''}
                    </span>
                  )}
                </div>

                {savedConfig?.hasApiKey && !editingApiKey ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="font-mono">{savedConfig.maskedApiKey}</span>
                      <span className="text-[11px] font-normal text-emerald-700">
                        (Saved &amp; active across all tabs)
                      </span>
                    </div>
                    {!savedConfig.envOverrides.apiKey && (
                      <button
                        type="button"
                        onClick={() => setEditingApiKey(true)}
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        Change Key
                      </button>
                    )}
                  </div>
                ) : (
                  <>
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
                            ? 'Paste a new CloudWave BD API Key (e.g. cw_...)'
                            : 'Paste your CloudWave BD API Key (e.g. cw_...)'
                        }
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 pr-14 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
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
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-rose-600">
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
                        <button
                          type="button"
                          onClick={() => {
                            setEditingApiKey(false);
                            setApiKeyInput('');
                            setClearSavedKey(false);
                          }}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* API Secret */}
              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    SMS API Secret {isCloudWaveActive ? '*' : '(Optional)'}
                  </label>
                  {savedConfig?.hasApiSecret && (
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" />
                      Active: {savedConfig.maskedApiSecret}
                      {savedConfig.envOverrides.apiSecret ? ' (from env)' : ''}
                    </span>
                  )}
                </div>

                {savedConfig?.hasApiSecret && !editingApiSecret ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="font-mono">{savedConfig.maskedApiSecret}</span>
                      <span className="text-[11px] font-normal text-emerald-700">
                        (Saved &amp; active across all tabs)
                      </span>
                    </div>
                    {!savedConfig.envOverrides.apiSecret && (
                      <button
                        type="button"
                        onClick={() => setEditingApiSecret(true)}
                        className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
                      >
                        Change Secret
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <input
                        type={showApiSecret ? 'text' : 'password'}
                        value={apiSecretInput}
                        onChange={(e) => {
                          setApiSecretInput(e.target.value);
                          if (e.target.value) setClearSavedSecret(false);
                        }}
                        autoComplete="new-password"
                        placeholder={
                          savedConfig?.hasApiSecret
                            ? 'Paste a new CloudWave BD API Secret'
                            : 'Paste your CloudWave BD API Secret'
                        }
                        className={`w-full rounded-xl border px-3.5 py-2.5 pr-14 font-mono text-sm text-slate-900 focus:bg-white focus:outline-none ${
                          isCloudWaveActive && !savedConfig?.hasApiSecret && !apiSecretInput.trim()
                            ? 'border-amber-400 bg-amber-50/50 focus:border-amber-500'
                            : 'border-slate-200 bg-slate-50 focus:border-indigo-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowApiSecret((p) => !p)}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                        aria-label={showApiSecret ? 'Hide API secret' : 'Show API secret'}
                      >
                        {showApiSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {savedConfig?.hasApiSecret && !savedConfig.envOverrides.apiSecret && (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-rose-600">
                          <input
                            type="checkbox"
                            checked={clearSavedSecret}
                            onChange={(e) => {
                              setClearSavedSecret(e.target.checked);
                              if (e.target.checked) setApiSecretInput('');
                            }}
                            className="h-3.5 w-3.5 rounded border-rose-300 text-rose-600"
                          />
                          Remove saved API secret on save
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingApiSecret(false);
                            setApiSecretInput('');
                            setClearSavedSecret(false);
                          }}
                          className="text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Endpoint URL */}
              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    Send SMS API Endpoint URL *
                  </label>
                  {!isCloudWaveActive && (
                    <button
                      type="button"
                      onClick={() => setEndpointUrl(CLOUDWAVE_SEND_URL)}
                      className="rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                    >
                      Use CloudWave BD URL
                    </button>
                  )}
                </div>
                <input
                  type="url"
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder={CLOUDWAVE_SEND_URL}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Pre-configured for <strong>CloudWave BD</strong> (
                  <code className="font-mono">{CLOUDWAVE_SEND_URL}</code>) using{' '}
                  <code className="font-mono">X-Api-Key</code> &amp;{' '}
                  <code className="font-mono">X-Api-Secret</code> headers. Supports Bangla/UTF-8,
                  batch campaigns, and <code className="font-mono">202 pending_approval</code>.
                </p>
              </div>

              {/* Sender ID */}
              <div className="md:col-span-2">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700">
                    Sender ID{' '}
                    <span className="font-normal text-slate-500">
                      (Optional — leave blank to use CloudWave BD default)
                    </span>
                  </label>
                  {isSavedCloudWave && savedConfig?.hasApiKey && savedConfig?.hasApiSecret && (
                    <button
                      type="button"
                      onClick={() => void loadSenders()}
                      disabled={loadingSenders}
                      className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-60"
                    >
                      {loadingSenders ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3 w-3" />
                      )}
                      Load Sender IDs
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value)}
                  placeholder="Optional — leave blank for account default, or pick below"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />

                {sendersError && (
                  <p className="mt-1.5 text-[11px] font-medium text-rose-600">{sendersError}</p>
                )}

                {senderOptions.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSenderId('')}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-all ${
                        !senderId.trim()
                          ? 'border-indigo-500 bg-indigo-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      Account Default
                      {defaultSenderFromApi ? ` (${defaultSenderFromApi})` : ''}
                    </button>
                    {senderOptions.map((opt) => {
                      const active = senderId.trim() === opt.sender_id;
                      return (
                        <button
                          key={opt.sender_id}
                          type="button"
                          onClick={() => setSenderId(opt.sender_id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-all ${
                            active
                              ? 'border-indigo-500 bg-indigo-600 text-white'
                              : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50'
                          }`}
                        >
                          <span>{opt.sender_id}</span>
                          {typeof opt.rate_bdt === 'number' && (
                            <span
                              className={`font-sans text-[10px] font-semibold ${
                                active ? 'text-indigo-100' : 'text-slate-500'
                              }`}
                            >
                              {opt.rate_bdt.toFixed(2)} BDT
                            </span>
                          )}
                          {typeof opt.unicode === 'boolean' && (
                            <span
                              className={`rounded px-1 py-0.5 font-sans text-[9px] font-bold ${
                                active
                                  ? 'bg-white/20 text-white'
                                  : opt.unicode
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-amber-50 text-amber-700'
                              }`}
                            >
                              {opt.unicode ? 'BN OK' : 'EN'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Legacy Auth Mode & Optional Campaign Endpoint (only needed for non-CloudWave providers) */}
              {!isCloudWaveActive && (
                <>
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

                  <div>
                    <label className="mb-1 block text-xs font-bold text-slate-700">
                      Campaign Endpoint URL (Optional)
                    </label>
                    <input
                      type="url"
                      autoComplete="off"
                      value={campaignEndpointUrl}
                      onChange={(e) => setCampaignEndpointUrl(e.target.value)}
                      placeholder="https://your-sms-provider.com/api/v1/campaigns"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Templates Section */}
            <div className="space-y-4 border-t border-slate-100 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-indigo-600" />
                  <h3 className="text-sm font-bold text-slate-900">Automated SMS Templates</h3>
                </div>
                {hasUnsavedTemplateChanges && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    Unsaved changes — click Save
                  </span>
                )}
              </div>

              {/* School Name / Auto Footer */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-indigo-950">
                    School Name / SMS Footer (Auto-added at the end of every SMS)
                  </label>
                  {settings.collegeName?.trim() &&
                    smsFooter.trim().toLowerCase() !== settings.collegeName.trim().toLowerCase() && (
                      <button
                        type="button"
                        onClick={() => setSmsFooter(settings.collegeName.trim())}
                        className="rounded-md border border-indigo-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
                      >
                        Use &ldquo;{settings.collegeName.trim()}&rdquo;
                      </button>
                    )}
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={smsFooter}
                  onChange={(e) => setSmsFooter(e.target.value)}
                  placeholder="e.g. Holy Child School"
                  className="w-full rounded-xl border border-indigo-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-indigo-800">
                  The server automatically appends <code className="font-mono">- {smsFooter.trim() || 'Your School Name'}</code> to every Late, Absent, Due, Fee Paid, and Campaign SMS (skips if already included in the text).
                </p>
              </div>

              {/* Late Entry Cutoff Time */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/55 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-amber-700 shrink-0" />
                    <label
                      htmlFor="late-entry-cutoff-time"
                      className="text-xs font-bold text-amber-950"
                    >
                      Late Entry Cutoff Time (Auto-mark Late after this time)
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {savedConfig && (
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                          savedConfig.settingsSyncedToDb
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-300 bg-amber-100 text-amber-900'
                        }`}
                      >
                        {savedConfig.settingsSyncedToDb
                          ? 'Synced to DB (all devices)'
                          : 'Local only (not synced yet)'}
                      </span>
                    )}
                  {lateEntryCutoffTime && (
                    <span className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      Late after {formatCutoffTime12h(lateEntryCutoffTime)} BST
                    </span>
                  )}
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2.5">
                  <input
                    id="late-entry-cutoff-time"
                    type="time"
                    value={lateEntryCutoffTime}
                    onChange={(e) => setLateEntryCutoffTime(e.target.value)}
                    className="rounded-xl border border-amber-300 bg-white px-3 py-2 font-mono text-sm font-semibold text-slate-900 focus:border-amber-500 focus:outline-none"
                  />
                  {lateEntryCutoffTime && (
                    <button
                      type="button"
                      onClick={() => setLateEntryCutoffTime('')}
                      className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                    >
                      Clear (Off)
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white/80 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-amber-900">
                    BD Time: {formatCurrentTime12h(getBdNow())}
                    <span className="sr-only">{bdClockTick}</span>
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-amber-900">
                  {lateEntryCutoffTime
                    ? `Uses official Bangladesh Standard Time (Asia/Dhaka, UTC+6) synced from the server. On today's date, marking a student Present (or scanning via Face Attendance) after ${formatCutoffTime12h(lateEntryCutoffTime)} BST will automatically save them as Late and trigger the Late SMS with the exact BD arrival time.`
                    : 'Optional: set a daily start cutoff time in official Bangladesh Time (e.g. 09:15 AM BST). Leaving this blank disables automatic Late marking.'}
                </p>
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
                    <code className="font-mono">[Date]</code>,{' '}
                    <code className="font-mono">[Time]</code>,{' '}
                    <code className="font-mono">[School Name]</code>
                    {' '}(exact time is always included automatically)
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Absent Attendance Template (Auto-sent when marked Absent)
                  </label>
                  <textarea
                    rows={3}
                    value={absentTemplate}
                    onChange={(e) => setAbsentTemplate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-rose-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variables: <code className="font-mono">[Student Name]</code>,{' '}
                    <code className="font-mono">[ID]</code>,{' '}
                    <code className="font-mono">[Date]</code>,{' '}
                    <code className="font-mono">[School Name]</code>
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-orange-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variables: <code className="font-mono">[Student Name]</code>,{' '}
                    <code className="font-mono">[Due Amount]</code>,{' '}
                    <code className="font-mono">[School Name]</code>
                  </p>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Fee Payment Confirmation Template (Auto-sent on fee collection)
                  </label>
                  <textarea
                    rows={3}
                    value={feePaidTemplate}
                    onChange={(e) => setFeePaidTemplate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variables: <code className="font-mono">[Paid Amount]</code>,{' '}
                    <code className="font-mono">[Student Name]</code>,{' '}
                    <code className="font-mono">[ID]</code>,{' '}
                    <code className="font-mono">[Receipt No]</code>,{' '}
                    <code className="font-mono">[Due Amount]</code>,{' '}
                    <code className="font-mono">[Date]</code>,{' '}
                    <code className="font-mono">[Time]</code>,{' '}
                    <code className="font-mono">[School Name]</code>
                    {' '}(exact time is always included automatically)
                  </p>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-700">
                    Online Admission Confirmation Template (Auto-sent on website form submit)
                  </label>
                  <textarea
                    rows={3}
                    value={admissionTemplate}
                    onChange={(e) => setAdmissionTemplate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-slate-500">
                    Variables: <code className="font-mono">[Guardian Name]</code>,{' '}
                    <code className="font-mono">[Student Name]</code>,{' '}
                    <code className="font-mono">[Class]</code>,{' '}
                    <code className="font-mono">[Ref ID]</code>,{' '}
                    <code className="font-mono">[Date]</code>,{' '}
                    <code className="font-mono">[Time]</code>,{' '}
                    <code className="font-mono">[School Name]</code>
                    {' '}(exact BD time is always included automatically)
                  </p>
                </div>
              </div>

              {/* Live Final SMS Preview */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Live Final SMS Preview
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'late', label: 'Late' },
                        { id: 'absent', label: 'Absent' },
                        { id: 'due', label: 'Due' },
                        { id: 'fee', label: 'Fee Paid' },
                        { id: 'admission', label: 'Admission' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewTemplateType(tab.id)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          previewTemplateType === tab.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 leading-relaxed break-words">
                  {templatePreviewText}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500">
                    {calculateSmsParts(templatePreviewText).chars} chars ·{' '}
                    {calculateSmsParts(templatePreviewText).parts} SMS part(s) (
                    {calculateSmsParts(templatePreviewText).encodingLabel})
                  </span>
                  <button
                    type="submit"
                    disabled={savingConfig}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold text-white transition-all disabled:opacity-60 ${
                      hasUnsavedTemplateChanges
                        ? 'bg-indigo-600 hover:bg-indigo-700 shadow-xs'
                        : 'bg-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    {savingConfig ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save Templates &amp; Footer
                  </button>
                </div>
              </div>

              {/* Auto Fee Payment SMS Switch inside Settings */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-emerald-950">
                      Auto-Send SMS When Fee Payment Is Received
                    </p>
                    <p className="text-[11px] text-emerald-800">
                      Automatically sends the total paid amount, receipt number, and remaining due
                      to the guardian phone whenever fees are collected.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoFeePaidSmsEnabled}
                  onClick={() => setAutoFeePaidSmsEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    autoFeePaidSmsEnabled ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      autoFeePaidSmsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Auto Absent SMS Switch inside Settings */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
                    <AlertCircle className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-rose-950">
                      Auto-Send SMS When Student Marked &ldquo;Absent&rdquo;
                    </p>
                    <p className="text-[11px] text-rose-800">
                      Automatically notifies the guardian phone whenever a student is marked Absent
                      (single or Mark Remaining Absent).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAbsentSmsEnabled}
                  onClick={() => setAutoAbsentSmsEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    autoAbsentSmsEnabled ? 'bg-rose-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      autoAbsentSmsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Auto Online Admission Confirmation SMS Switch inside Settings */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50/70 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-100 text-teal-700">
                    <Send className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-teal-950">
                      Auto-Send Confirmation SMS on Online Admission Form Submit
                    </p>
                    <p className="text-[11px] text-teal-800">
                      Automatically sends a confirmation SMS with reference ID and Bangladesh time
                      to the applicant&apos;s phone when submitted from your website.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoAdmissionSmsEnabled}
                  onClick={() => setAutoAdmissionSmsEnabled((v) => !v)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    autoAdmissionSmsEnabled ? 'bg-teal-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                      autoAdmissionSmsEnabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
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

            {/* CloudWave BD Account Card */}
            {isSavedCloudWave && savedConfig?.hasApiKey && savedConfig?.hasApiSecret && (
              <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                    <Wallet className="h-4 w-4 text-emerald-600" />
                    CloudWave BD Wallet
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadBalance(false)}
                    disabled={loadingBalance}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-50 disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3 w-3 ${loadingBalance ? 'animate-spin' : ''}`} />
                    Check Balance
                  </button>
                </div>

                {balanceInfo?.ok ? (
                  <div>
                    <p className="font-mono text-2xl font-bold text-emerald-950 tabular-nums">
                      {Number(balanceInfo.balance ?? 0).toFixed(2)}{' '}
                      <span className="text-sm font-semibold text-emerald-700">
                        {balanceInfo.currency || 'BDT'}
                      </span>
                    </p>
                    {balanceInfo.clientEmail && (
                      <p className="mt-0.5 text-[11px] text-emerald-800/80">
                        Account: {balanceInfo.clientEmail}
                      </p>
                    )}
                  </div>
                ) : balanceInfo?.error ? (
                  <p className="text-xs font-medium text-rose-600">{balanceInfo.error}</p>
                ) : (
                  <p className="text-xs text-emerald-800/80">
                    Click &ldquo;Check Balance&rdquo; to verify your credentials and wallet credit.
                  </p>
                )}
              </div>
            )}

            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 text-xs text-indigo-950 space-y-2">
              <p className="flex items-center gap-1.5 font-bold text-indigo-900">
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
                Built-In Security &amp; Reliability
              </p>
              <ul className="list-disc space-y-1.5 pl-4 text-indigo-900/85">
                <li>
                  Both API Key and API Secret stay strictly on the server (or in{' '}
                  <code className="font-mono">SMS_API_KEY</code> /{' '}
                  <code className="font-mono">SMS_API_SECRET</code> env vars).
                </li>
                <li>All SMS requests route through the built-in server proxy to avoid CORS issues.</li>
                <li>Bangla (UTF-8) messages and CloudWave BD batch campaigns are supported natively.</li>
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
              {effectiveCampaignFooter && (
                <p className="mt-1.5 text-[11px] text-indigo-700">
                  Auto-appended footer:{' '}
                  <strong className="font-semibold">- {effectiveCampaignFooter}</strong>{' '}
                  (included in char &amp; SMS count above)
                </p>
              )}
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
              {(savedConfig?.campaignEndpointUrl || isSavedCloudWave) && (
                <span className="rounded bg-violet-50 px-2 py-0.5 text-[10px] font-bold text-violet-700">
                  {isSavedCloudWave ? 'CloudWave Batch API' : 'Campaign API'}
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
                <option value="absent">Absent Attendance</option>
                <option value="due">Fee Due</option>
                <option value="fee">Fee Paid</option>
                <option value="admission">Online Admission</option>
                <option value="certificate">Certificates (TC/Prottoyon)</option>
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
                            {entry.attempts && entry.attempts > 1
                              ? entry.status === 'sent'
                                ? ` · Sent on attempt ${entry.attempts}`
                                : ` · ${entry.attempts} attempts`
                              : ''}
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
