import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { emitAppToast, formatBdDateTime } from '../utils/smsService';

interface SecurityEventItem {
  id: string;
  at: string;
  type: 'waf_block' | 'rate_limit' | 'ip_banned' | 'scanner_probe' | 'csrf_block' | 'manual_ban';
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
  events: SecurityEventItem[];
}

interface SecurityFirewallViewProps {
  authToken?: string;
}

const EVENT_TYPE_BADGE: Record<SecurityEventItem['type'], { label: string; cls: string }> = {
  waf_block: { label: 'WAF Block', cls: 'border-rose-200 bg-rose-50 text-rose-800' },
  rate_limit: { label: 'Rate Limit', cls: 'border-amber-200 bg-amber-50 text-amber-800' },
  ip_banned: { label: 'Auto-Ban', cls: 'border-red-300 bg-red-100 text-red-900' },
  scanner_probe: { label: 'Bot Probe', cls: 'border-purple-200 bg-purple-50 text-purple-800' },
  csrf_block: { label: 'Origin Block', cls: 'border-orange-200 bg-orange-50 text-orange-800' },
  manual_ban: { label: 'Manual Ban', cls: 'border-slate-300 bg-slate-100 text-slate-800' },
};

export function SecurityFirewallView({ authToken }: SecurityFirewallViewProps) {
  const [status, setStatus] = useState<FirewallStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [banIpInput, setBanIpInput] = useState('');
  const [banReasonInput, setBanReasonInput] = useState('');
  const [banBusy, setBanBusy] = useState(false);
  const [unbanBusyIp, setUnbanBusyIp] = useState<string | null>(null);
  const [clearingEvents, setClearingEvents] = useState(false);

  const headers = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/security/status', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        cache: 'no-store',
      });
      const data = (await res.json()) as FirewallStatusResponse & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not load firewall status.');
      }
      setStatus(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach security monitor.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleBanIp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banIpInput.trim()) return;
    setBanBusy(true);
    try {
      const res = await fetch('/api/admin/security/ban', {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          ip: banIpInput.trim(),
          reason: banReasonInput.trim() || 'Blocked manually from Security Firewall',
        }),
      });
      const data = (await res.json()) as FirewallStatusResponse & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not block IP.');
      }
      setStatus(data);
      setBanIpInput('');
      setBanReasonInput('');
      emitAppToast('IP address blocked for 24 hours.', 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Block failed.', 'error');
    } finally {
      setBanBusy(false);
    }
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
              <h2 className="text-lg font-bold tracking-tight">Security Firewall & DDoS Shield</h2>
              <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                <CheckCircle2 className="h-3 w-3" />
                Active Protection
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-300">
              Multi-layer application firewall protecting your website, admin panel, login forms, and SMS gateway from spam floods, bot scanners, and injection attacks.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Live Metrics */}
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
            <span>Blocked IPs Active</span>
            <Ban className="h-4 w-4 text-purple-600" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-purple-900 tabular-nums">
            {status?.stats.activeBannedIps ?? '—'}
          </p>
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

      {/* IP Block Manager */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Manual IP Blocklist</h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Temporarily block any abusive IP address for 24 hours.
            </p>
          </div>
          <form onSubmit={handleBanIp} className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                IP Address
              </label>
              <input
                type="text"
                value={banIpInput}
                onChange={(e) => setBanIpInput(e.target.value)}
                placeholder="e.g. 203.0.113.45"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                Reason (Optional)
              </label>
              <input
                type="text"
                value={banReasonInput}
                onChange={(e) => setBanReasonInput(e.target.value)}
                placeholder="Spam or repeated unauthorized attempts"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-rose-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={banBusy || !banIpInput.trim()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold text-white hover:bg-rose-800 disabled:opacity-60"
            >
              {banBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
              Block IP (24h)
            </button>
          </form>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Currently Blocked ({status?.activeBans.length ?? 0})
            </h4>
            {!status || status.activeBans.length === 0 ? (
              <p className="text-xs text-slate-400">No IPs are currently blocked.</p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {status.activeBans.map((ban) => (
                  <div
                    key={ban.ipKey}
                    className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/60 p-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-bold text-slate-900">{ban.maskedIp}</p>
                      <p className="truncate text-[10px] text-slate-600">{ban.reason}</p>
                      <p className="text-[10px] text-slate-400">
                        Until {formatBdDateTime(ban.expiresAt)}
                      </p>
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

        {/* Recent Firewall Events */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Recent Blocked Events</h3>
              <p className="text-[11px] text-slate-500">
                Real-time log of blocked scans, rate-limits, and suspicious payloads.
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
                          <div className="font-mono text-[10px] text-slate-500 truncate max-w-[300px]">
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
    </div>
  );
}
