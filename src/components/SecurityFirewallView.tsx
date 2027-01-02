import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Cpu,
  Globe,
  History,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import { emitAppToast, formatBdDateTime } from '../utils/smsService';

type DeviceKind = 'mobile' | 'tablet' | 'desktop' | 'api';

interface SecurityEventItem {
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

interface ActiveBanItem {
  ipKey: string;
  maskedIp: string;
  reason: string;
  expiresAt: string;
  manual: boolean;
}

interface BlockedDeviceItem {
  deviceId: string;
  fingerprint: string;
  deviceLabel: string;
  deviceKind: DeviceKind;
  reason: string;
  createdAt: string;
  expiresAt: string;
}

interface FirewallProtectionItem {
  id: string;
  label: string;
  detail: string;
  enabled: boolean;
}

interface FirewallStatusResponse {
  ok: boolean;
  firewallActive: boolean;
  startedAt: string;
  stats: {
    totalRequestsInspected: number;
    totalBlocked: number;
    totalRateLimited: number;
    totalScannerProbes: number;
    totalWafBlocks: number;
    totalCsrfBlocks: number;
    activeBannedIps: number;
    activeSseConnections: number;
  };
  protections: FirewallProtectionItem[];
  activeBans: ActiveBanItem[];
  blockedDevices?: BlockedDeviceItem[];
  events: SecurityEventItem[];
}

interface ActiveSessionItem {
  sid: string;
  userId: string;
  role: 'admin' | 'teacher' | 'student';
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
  isCurrent: boolean;
  isCurrentDevice?: boolean;
}

interface LoginHistoryItem {
  id: string;
  at: string;
  status: 'success' | 'failed' | 'logout' | 'revoked';
  role: 'admin' | 'teacher' | 'student';
  userCode: string;
  userName: string;
  ip: string;
  site: string;
  device: string;
  deviceId: string;
  deviceKind: DeviceKind;
  deviceFingerprint: string;
  isDeviceBlocked?: boolean;
  note?: string;
}

interface SessionsStatusResponse {
  ok: boolean;
  stats: {
    totalActive: number;
    activeAdmins: number;
    activeTeachers: number;
    activeStudents: number;
    failedLast24h: number;
    blockedDevicesCount?: number;
    totalHistory: number;
  };
  activeSessions: ActiveSessionItem[];
  blockedDevices?: BlockedDeviceItem[];
  loginHistory: LoginHistoryItem[];
}

interface SecurityFirewallViewProps {
  authToken?: string;
}

type SecurityTab = 'logins' | 'firewall';

const EVENT_TYPE_BADGE: Record<SecurityEventItem['type'], { label: string; cls: string }> = {
  waf_block: { label: 'WAF Block', cls: 'border-rose-200 bg-rose-50 text-rose-800' },
  rate_limit: { label: 'Rate Limit', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  ip_banned: { label: 'Auto-Ban', cls: 'border-red-300 bg-red-100 text-red-900' },
  scanner_probe: { label: 'Bot Probe', cls: 'border-purple-200 bg-purple-50 text-purple-800' },
  csrf_block: { label: 'Origin Block', cls: 'border-orange-200 bg-orange-50 text-orange-800' },
  manual_ban: { label: 'Manual Ban', cls: 'border-slate-300 bg-slate-100 text-slate-800' },
  device_blocked: { label: 'Device Block', cls: 'border-rose-300 bg-rose-100 text-rose-900' },
};

const ROLE_BADGE: Record<'admin' | 'teacher' | 'student', string> = {
  admin: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  teacher: 'border-teal-200 bg-teal-50 text-teal-800',
  student: 'border-sky-200 bg-sky-50 text-sky-800',
};

const LOGIN_STATUS_BADGE: Record<LoginHistoryItem['status'], { label: string; cls: string }> = {
  success: { label: 'Logged In', cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  failed: { label: 'Failed', cls: 'border-rose-200 bg-rose-50 text-rose-800' },
  logout: { label: 'Signed Out', cls: 'border-slate-200 bg-slate-100 text-slate-700' },
  revoked: { label: 'Force Out', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
};

function DeviceIcon({ kind, className }: { kind: DeviceKind; className?: string }) {
  if (kind === 'mobile') return <Smartphone className={className} />;
  if (kind === 'tablet') return <Tablet className={className} />;
  if (kind === 'api') return <Cpu className={className} />;
  return <Laptop className={className} />;
}

export function SecurityFirewallView({ authToken }: SecurityFirewallViewProps) {
  const [activeTab, setActiveTab] = useState<SecurityTab>('logins');

  const [status, setStatus] = useState<FirewallStatusResponse | null>(null);
  const [sessionsData, setSessionsData] = useState<SessionsStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [banIpInput, setBanIpInput] = useState('');
  const [banReasonInput, setBanReasonInput] = useState('');
  const [banBusy, setBanBusy] = useState(false);
  const [unbanBusyIp, setUnbanBusyIp] = useState<string | null>(null);
  const [clearingEvents, setClearingEvents] = useState(false);

  const [revokingSid, setRevokingSid] = useState<string | null>(null);
  const [confirmBanIp, setConfirmBanIp] = useState<string | null>(null);
  const [confirmBanDeviceKey, setConfirmBanDeviceKey] = useState<string | null>(null);
  const [banDeviceBusy, setBanDeviceBusy] = useState(false);
  const [unbanBusyDeviceId, setUnbanBusyDeviceId] = useState<string | null>(null);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | LoginHistoryItem['status']>('all');

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const authH = authToken ? { Authorization: `Bearer ${authToken}` } : undefined;
      const [fwRes, sessRes] = await Promise.all([
        fetch('/api/admin/security/status', { headers: authH, cache: 'no-store' }),
        fetch('/api/admin/security/sessions', { headers: authH, cache: 'no-store' }),
      ]);
      const fwJson = (await fwRes.json()) as FirewallStatusResponse & { error?: string };
      const sessJson = (await sessRes.json()) as SessionsStatusResponse & { error?: string };
      if (!fwRes.ok || !fwJson.ok) {
        throw new Error(fwJson.error || 'Could not load firewall status.');
      }
      if (!sessRes.ok || !sessJson.ok) {
        throw new Error(sessJson.error || 'Could not load active sessions.');
      }
      setStatus(fwJson);
      setSessionsData(sessJson);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach security monitor.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleBanIp = async (ip: string, reason?: string) => {
    const cleanIp = ip.trim();
    if (!cleanIp) return;
    setBanBusy(true);
    try {
      const res = await fetch('/api/admin/security/ban', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          ip: cleanIp,
          reason: reason?.trim() || 'Blocked manually from Security Firewall',
        }),
      });
      const data = (await res.json()) as FirewallStatusResponse & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not block IP.');
      }
      setStatus(data);
      setBanIpInput('');
      setBanReasonInput('');
      setConfirmBanIp(null);
      emitAppToast(`IP ${cleanIp} blocked for 24 hours.`, 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Block failed.', 'error');
    } finally {
      setBanBusy(false);
    }
  };

  const handleBanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void handleBanIp(banIpInput, banReasonInput);
  };

  const handleUnban = async (ipKey: string) => {
    setUnbanBusyIp(ipKey);
    try {
      const res = await fetch('/api/admin/security/unban', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ ip: ipKey }),
      });
      const data = (await res.json()) as FirewallStatusResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not unblock IP.');
      setStatus(data);
      emitAppToast('IP address unblocked.', 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Unblock failed.', 'error');
    } finally {
      setUnbanBusyIp(null);
    }
  };

  const handleBanDevice = async (params: {
    deviceId: string;
    deviceFingerprint?: string;
    deviceLabel: string;
    deviceKind: DeviceKind;
    reason?: string;
  }) => {
    setBanDeviceBusy(true);
    try {
      const res = await fetch('/api/admin/security/devices/ban', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          deviceId: params.deviceId,
          deviceFingerprint: params.deviceFingerprint,
          deviceLabel: params.deviceLabel,
          deviceKind: params.deviceKind,
          reason: params.reason || `Blocked device (${params.deviceLabel})`,
          durationHours: 24,
        }),
      });
      const data = (await res.json()) as SessionsStatusResponse & {
        revokedSessions?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not block device.');
      }
      setSessionsData(data);
      setConfirmBanDeviceKey(null);
      emitAppToast(
        `Device ${params.deviceId} blocked for 24h${
          data.revokedSessions ? ` (${data.revokedSessions} session ended)` : ''
        }.`,
        'success'
      );
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Device block failed.', 'error');
    } finally {
      setBanDeviceBusy(false);
    }
  };

  const handleUnbanDevice = async (deviceId: string) => {
    setUnbanBusyDeviceId(deviceId);
    try {
      const res = await fetch('/api/admin/security/devices/unban', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ deviceId }),
      });
      const data = (await res.json()) as SessionsStatusResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not unblock device.');
      setSessionsData(data);
      emitAppToast(`Device ${deviceId} unblocked.`, 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Unblock failed.', 'error');
    } finally {
      setUnbanBusyDeviceId(null);
    }
  };

  const handleRevokeSession = async (session: ActiveSessionItem) => {
    setRevokingSid(session.sid);
    try {
      const res = await fetch('/api/admin/security/sessions/revoke', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ sid: session.sid }),
      });
      const data = (await res.json()) as SessionsStatusResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to revoke session.');
      setSessionsData(data);
      emitAppToast(`Force logged out ${session.userName} (${session.ip}).`, 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Could not revoke session.', 'error');
    } finally {
      setRevokingSid(null);
    }
  };

  const handleClearEvents = async () => {
    setClearingEvents(true);
    try {
      const res = await fetch('/api/admin/security/clear-events', {
        method: 'POST',
        headers: headers(),
      });
      const data = (await res.json()) as FirewallStatusResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not clear events.');
      setStatus(data);
      emitAppToast('Security event log cleared.', 'info');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Failed to clear log.', 'error');
    } finally {
      setClearingEvents(false);
    }
  };

  const handleClearHistory = async () => {
    setClearingHistory(true);
    try {
      const res = await fetch('/api/admin/security/sessions/clear-history', {
        method: 'POST',
        headers: headers(),
      });
      const data = (await res.json()) as SessionsStatusResponse & { error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error || 'Could not clear login history.');
      setSessionsData(data);
      emitAppToast('Login history cleared.', 'info');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Failed to clear history.', 'error');
    } finally {
      setClearingHistory(false);
    }
  };

  const blockedDevicesList = sessionsData?.blockedDevices ?? status?.blockedDevices ?? [];

  const filteredHistory = useMemo(() => {
    const list = sessionsData?.loginHistory ?? [];
    const q = historySearch.trim().toLowerCase();
    return list.filter((item) => {
      if (historyFilter !== 'all' && item.status !== historyFilter) return false;
      if (!q) return true;
      return (
        item.ip.toLowerCase().includes(q) ||
        item.site.toLowerCase().includes(q) ||
        item.device.toLowerCase().includes(q) ||
        (item.deviceId || '').toLowerCase().includes(q) ||
        item.userName.toLowerCase().includes(q) ||
        item.userCode.toLowerCase().includes(q) ||
        item.role.toLowerCase().includes(q)
      );
    });
  }, [sessionsData, historySearch, historyFilter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 p-6 text-white shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-500/20 text-emerald-300">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold tracking-tight">Security Firewall & Active Devices</h2>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Active Protection
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              See exact IP addresses, device names &amp; IDs, login origin sites, and block suspicious IPs or devices instantly (even if they switch IP/VPN).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab('logins')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'logins'
              ? 'bg-indigo-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Active Logins & Devices
          <span
            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
              activeTab === 'logins' ? 'bg-white/20 text-white' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            {sessionsData?.stats.totalActive ?? 0} live
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('firewall')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            activeTab === 'firewall'
              ? 'bg-indigo-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Blocked IPs & Devices
          <span
            className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
              activeTab === 'firewall' ? 'bg-white/20 text-white' : 'bg-rose-50 text-rose-700'
            }`}
          >
            {(status?.stats.activeBannedIps ?? 0) + blockedDevicesList.length}
          </span>
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {activeTab === 'logins' ? (
        <div className="space-y-5">
          {/* Login KPIs */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                <span>Active Logins Now</span>
                <Users className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-emerald-900 tabular-nums">
                {sessionsData?.stats.totalActive ?? '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-indigo-700">
                <span>Admin / Staff / Student</span>
                <ShieldCheck className="h-4 w-4 text-indigo-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-indigo-900 tabular-nums">
                {sessionsData
                  ? `${sessionsData.stats.activeAdmins}/${sessionsData.stats.activeTeachers}/${sessionsData.stats.activeStudents}`
                  : '—'}
              </p>
            </div>
            <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-purple-700">
                <span>Blocked Devices</span>
                <Smartphone className="h-4 w-4 text-purple-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-purple-900 tabular-nums">
                {blockedDevicesList.length}
              </p>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
                <span>Failed Logins (24h)</span>
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-rose-900 tabular-nums">
                {sessionsData?.stats.failedLast24h ?? '—'}
              </p>
            </div>
          </div>

          {/* Active Sessions Table */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col gap-1 border-b border-slate-200 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Currently Active Logins</h3>
                <p className="text-[11px] text-slate-500">
                  Blocking a device kicks it out immediately and keeps it blocked for 24h even if its IP address changes.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                Live Sessions
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">User & Role</th>
                    <th className="px-4 py-2.5">IP Address & Site</th>
                    <th className="px-4 py-2.5">Device Name & ID</th>
                    <th className="px-4 py-2.5">Login / Last Active (BD)</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading && !sessionsData ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-indigo-500" />
                        Loading active sessions...
                      </td>
                    </tr>
                  ) : !sessionsData || sessionsData.activeSessions.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400">
                        No active sessions tracked yet.
                      </td>
                    </tr>
                  ) : (
                    sessionsData.activeSessions.map((sess) => {
                      const isThisDevice = Boolean(sess.isCurrent || sess.isCurrentDevice);
                      return (
                        <tr
                          key={sess.sid}
                          className={sess.isCurrent ? 'bg-indigo-50/35' : 'hover:bg-slate-50/70'}
                        >
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-900">{sess.userName}</span>
                              {sess.isCurrent && (
                                <span className="rounded bg-indigo-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                                  This Device
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span
                                className={`inline-flex rounded border px-1.5 py-0 text-[10px] font-bold uppercase ${ROLE_BADGE[sess.role]}`}
                              >
                                {sess.role}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {sess.userCode}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-mono text-xs font-bold text-slate-900">
                              {sess.ip}
                            </div>
                            <div className="mt-1 inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                              <Globe className="h-2.5 w-2.5 shrink-0 text-indigo-500" />
                              <span className="max-w-[180px] truncate">{sess.site}</span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-800">
                              <DeviceIcon
                                kind={sess.deviceKind}
                                className="h-3.5 w-3.5 shrink-0 text-indigo-600"
                              />
                              <span>{sess.device}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] font-semibold text-slate-500">
                              ID: {sess.deviceId}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-slate-600">
                            <div>In: {formatBdDateTime(sess.loggedInAt)}</div>
                            <div className="text-[10px] font-medium text-emerald-700">
                              Active: {formatBdDateTime(sess.lastActiveAt)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {!sess.isCurrent ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={revokingSid === sess.sid}
                                    onClick={() => void handleRevokeSession(sess)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                                  >
                                    {revokingSid === sess.sid ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <LogOut className="h-3 w-3" />
                                    )}
                                    Force Out
                                  </button>

                                  {!isThisDevice && (
                                    confirmBanDeviceKey === sess.sid ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={banDeviceBusy}
                                          onClick={() =>
                                            void handleBanDevice({
                                              deviceId: sess.deviceId,
                                              deviceFingerprint: sess.deviceFingerprint,
                                              deviceLabel: sess.device,
                                              deviceKind: sess.deviceKind,
                                              reason: `Blocked from active login (${sess.userName})`,
                                            })
                                          }
                                          className="rounded-lg bg-purple-700 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-purple-800"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmBanDeviceKey(null)}
                                          className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmBanDeviceKey(sess.sid)}
                                        className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2 py-1.5 text-[11px] font-semibold text-purple-800 hover:bg-purple-100"
                                      >
                                        <Ban className="h-3 w-3" />
                                        Block Device
                                      </button>
                                    )
                                  )}

                                  {confirmBanIp === sess.ip ? (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        disabled={banBusy}
                                        onClick={() =>
                                          void handleBanIp(
                                            sess.ip,
                                            `Blocked from active session (${sess.userName})`
                                          )
                                        }
                                        className="rounded-lg bg-rose-600 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmBanIp(null)}
                                        className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmBanIp(sess.ip)}
                                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                                    >
                                      <Ban className="h-3 w-3" />
                                      Block IP
                                    </button>
                                  )}
                                </>
                              ) : (
                                <span className="text-[11px] font-medium text-slate-400">
                                  Current session
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Login History Table */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 pr-2 text-sm font-bold text-slate-900">
                  <History className="h-4 w-4 text-indigo-600" />
                  Login History
                </span>
                <div className="relative min-w-[200px] flex-1 max-w-xs">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search IP, device ID, site, user..."
                    className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={historyFilter}
                  onChange={(e) =>
                    setHistoryFilter(e.target.value as 'all' | LoginHistoryItem['status'])
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">All Events</option>
                  <option value="success">Logged In</option>
                  <option value="failed">Failed Attempts</option>
                  <option value="logout">Signed Out</option>
                  <option value="revoked">Force Out</option>
                </select>
              </div>
              {(sessionsData?.loginHistory.length ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={clearingHistory}
                  onClick={() => void handleClearHistory()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear History
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Time (BD)</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5">User & Role</th>
                    <th className="px-4 py-2.5">IP & Site</th>
                    <th className="px-4 py-2.5">Device & ID</th>
                    <th className="px-4 py-2.5 text-right">Device Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                        No login events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((item) => {
                      const badge = LOGIN_STATUS_BADGE[item.status];
                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500">
                            {formatBdDateTime(item.at)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {item.note && (
                              <div className="mt-0.5 text-[10px] text-slate-400">{item.note}</div>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-semibold text-slate-900">{item.userName}</div>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span
                                className={`inline-flex rounded border px-1.5 py-0 text-[9px] font-bold uppercase ${ROLE_BADGE[item.role]}`}
                              >
                                {item.role}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {item.userCode}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="font-mono text-[11px] font-bold text-slate-800">
                              {item.ip}
                            </div>
                            <div className="max-w-[170px] truncate font-mono text-[10px] text-slate-500">
                              {item.site}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
                              <DeviceIcon
                                kind={item.deviceKind}
                                className="h-3.5 w-3.5 shrink-0 text-slate-500"
                              />
                              <span>{item.device}</span>
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                              {item.deviceId}
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {item.isDeviceBlocked ? (
                              <button
                                type="button"
                                disabled={unbanBusyDeviceId === item.deviceId}
                                onClick={() => void handleUnbanDevice(item.deviceId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100"
                              >
                                <Unlock className="h-3 w-3" />
                                Unblock
                              </button>
                            ) : confirmBanDeviceKey === item.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={banDeviceBusy}
                                  onClick={() =>
                                    void handleBanDevice({
                                      deviceId: item.deviceId,
                                      deviceFingerprint: item.deviceFingerprint,
                                      deviceLabel: item.device,
                                      deviceKind: item.deviceKind,
                                      reason: `Blocked from login history (${item.status}: ${item.userName})`,
                                    })
                                  }
                                  className="rounded-lg bg-purple-700 px-2 py-1 text-[11px] font-bold text-white hover:bg-purple-800"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmBanDeviceKey(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmBanDeviceKey(item.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-purple-200 bg-purple-50 px-2.5 py-1 text-[11px] font-semibold text-purple-800 hover:bg-purple-100"
                              >
                                <Ban className="h-3 w-3" />
                                Block Device
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Live Firewall Metrics */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                <span>Requests Inspected</span>
                <Activity className="h-4 w-4 text-indigo-500" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-slate-900 tabular-nums">
                {status?.stats.totalRequestsInspected ?? '—'}
              </p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
                <span>Attacks Blocked</span>
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-rose-900 tabular-nums">
                {status?.stats.totalBlocked ?? '—'}
              </p>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-700">
                <span>Rate-Limited Requests</span>
                <Lock className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-amber-900 tabular-nums">
                {status?.stats.totalRateLimited ?? '—'}
              </p>
            </div>

            <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs font-semibold text-purple-700">
                <span>Blocked IPs / Devices</span>
                <Ban className="h-4 w-4 text-purple-600" />
              </div>
              <p className="mt-1.5 text-2xl font-bold text-purple-900 tabular-nums">
                {status ? `${status.stats.activeBannedIps} / ${blockedDevicesList.length}` : '—'}
              </p>
            </div>
          </div>

          {/* Blocked Devices & Manual IP Blocklist */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* Blocked Devices Panel */}
            <div className="rounded-2xl border border-purple-200 bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Blocked Devices ({blockedDevicesList.length})
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Devices blocked from **Active Logins & Devices** stay blocked even if they change IP or WiFi.
                  </p>
                </div>
                <Smartphone className="h-5 w-5 text-purple-600" />
              </div>

              {blockedDevicesList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-400">
                  No devices are currently blocked.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {blockedDevicesList.map((dev) => (
                    <div
                      key={dev.deviceId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-purple-200 bg-purple-50/60 p-3 text-xs"
                    >
                      <div className="min-w-0 flex items-start gap-2.5">
                        <DeviceIcon
                          kind={dev.deviceKind}
                          className="mt-0.5 h-4 w-4 shrink-0 text-purple-700"
                        />
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">{dev.deviceLabel}</p>
                          <p className="font-mono text-[10px] font-semibold text-purple-800">
                            {dev.deviceId}
                          </p>
                          <p className="truncate text-[10px] text-slate-600">{dev.reason}</p>
                          <p className="text-[10px] text-slate-400">
                            Until {formatBdDateTime(dev.expiresAt)}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={unbanBusyDeviceId === dev.deviceId}
                        onClick={() => void handleUnbanDevice(dev.deviceId)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Unlock className="h-3 w-3" />
                        Unblock
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Manual IP Blocklist */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Manual IP Blocklist</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Temporarily block any abusive IP address for 24 hours.
                </p>
              </div>
              <form onSubmit={handleBanSubmit} className="space-y-2.5">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={banIpInput}
                    onChange={(e) => setBanIpInput(e.target.value)}
                    placeholder="IP e.g. 203.0.113.45"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={banReasonInput}
                    onChange={(e) => setBanReasonInput(e.target.value)}
                    placeholder="Reason (optional)"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={banBusy || !banIpInput.trim()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60"
                >
                  {banBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Ban className="h-3.5 w-3.5" />
                  )}
                  Block IP (24h)
                </button>
              </form>

              <div className="border-t border-slate-100 pt-3">
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Currently Blocked IPs ({status?.activeBans.length ?? 0})
                </h4>
                {!status || status.activeBans.length === 0 ? (
                  <p className="text-xs text-slate-400">No IPs are currently blocked.</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {status.activeBans.map((ban) => (
                      <div
                        key={ban.ipKey}
                        className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-bold text-slate-900">{ban.maskedIp}</p>
                          <p className="truncate text-[10px] text-slate-600">{ban.reason}</p>
                        </div>
                        <button
                          type="button"
                          disabled={unbanBusyIp === ban.ipKey}
                          onClick={() => void handleUnban(ban.ipKey)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Unlock className="h-3 w-3" />
                          Unban
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Active Protection Layers */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3.5 text-sm font-bold text-slate-900">Active Protection Modules</h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {(status?.protections ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex items-start gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3.5"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">{item.label}</p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Firewall Events */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Blocked Events</h3>
                <p className="text-[11px] text-slate-500">
                  Real-time log of blocked scans, devices, rate-limits, and suspicious payloads.
                </p>
              </div>
              {(status?.events.length ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={clearingEvents}
                  onClick={() => void handleClearEvents()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear Log
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Time (BD)</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Client IP</th>
                    <th className="px-4 py-2.5">Path & Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {!status || status.events.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-10 text-center text-slate-400">
                        All clear — no attacks or blocked events recorded since server start.
                      </td>
                    </tr>
                  ) : (
                    status.events.map((ev) => {
                      const badge = EVENT_TYPE_BADGE[ev.type];
                      return (
                        <tr key={ev.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-slate-500">
                            {formatBdDateTime(ev.at)}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-[11px] font-semibold text-slate-700">
                            {ev.ip}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="max-w-[300px] truncate font-mono text-[10px] text-slate-500">
                              {ev.method} {ev.path}
                            </div>
                            <div className="text-[11px] font-medium text-slate-800">{ev.reason}</div>
                          </td>
                        </tr>
                      );
                    })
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
