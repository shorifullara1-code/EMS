import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INITIAL_COLLEGE_STATE } from '../data/seedData';
import {
  AcademicYearConfig,
  AttendanceStatus,
  AuthSession,
  ClassPromotionLog,
  CollegeClass,
  CollegeSettings,
  CollegeState,
  CustomFeeHead,
  ExamConfig,
  FeeCategory,
  FeeInvoice,
  FeeRule,
  FeeTransaction,
  FeeTransactionLineItem,
  PaymentMethod,
  QuestionPaper,
  Student,
  Teacher,
} from '../types/college';
import {
  appCache,
  clearAllCaches,
  flushScheduledStorageWrite,
  loadBackupFromIdb,
  saveBackupToIdb,
  scheduleBackupToIdb,
  scheduleStorageWrite,
} from '../utils/cacheManager';
import {
  formatCurrentTime,
  generateId,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
  resolveFeeRule,
} from '../utils/formatters';

const STORAGE_KEY = 'campusledger_data_v2';
const LEGACY_STORAGE_KEY = 'campusledger_data_v1';

function normalizeCollegeState(parsed: unknown): CollegeState | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Partial<CollegeState>;
  if (
    !Array.isArray(obj.classes) ||
    !Array.isArray(obj.students) ||
    !Array.isArray(obj.invoices) ||
    !Array.isArray(obj.transactions) ||
    !Array.isArray(obj.attendance) ||
    !obj.settings
  ) {
    return null;
  }

  return {
    classes: obj.classes,
    students: obj.students,
    teachers: Array.isArray(obj.teachers)
      ? obj.teachers
      : INITIAL_COLLEGE_STATE.teachers,
    invoices: obj.invoices,
    transactions: obj.transactions,
    attendance: obj.attendance,
    feeRules: Array.isArray(obj.feeRules)
      ? obj.feeRules
      : INITIAL_COLLEGE_STATE.feeRules,
    customFeeHeads: Array.isArray(obj.customFeeHeads)
      ? obj.customFeeHeads
      : INITIAL_COLLEGE_STATE.customFeeHeads,
    exams: Array.isArray(obj.exams)
      ? obj.exams
      : INITIAL_COLLEGE_STATE.exams,
    questionPapers: Array.isArray(obj.questionPapers)
      ? obj.questionPapers
      : INITIAL_COLLEGE_STATE.questionPapers ?? [],
    settings: {
      ...INITIAL_COLLEGE_STATE.settings,
      ...obj.settings,
    },
  };
}

function loadInitialState(): { state: CollegeState; hadStored: boolean; loadError: string | null } {
  try {
    if (localStorage.getItem(LEGACY_STORAGE_KEY)) {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { state: INITIAL_COLLEGE_STATE, hadStored: false, loadError: null };
    }
    const parsed = JSON.parse(raw);
    const normalized = normalizeCollegeState(parsed);
    if (normalized) {
      return { state: normalized, hadStored: true, loadError: null };
    }
    return {
      state: INITIAL_COLLEGE_STATE,
      hadStored: false,
      loadError: 'Cached data structure was outdated or invalid; restored default state safely.',
    };
  } catch {
    return {
      state: INITIAL_COLLEGE_STATE,
      hadStored: false,
      loadError: 'Unable to read saved browser cache; restored clean fallback data.',
    };
  }
}

export interface AdmitStudentPayload {
  name: string;
  fatherName: string;
  motherName: string;
  phone: string;
  guardianPhone: string;
  email: string;
  address: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female' | 'Other';
  bloodGroup: string;
  classId: string;
  section: string;
  rollNo: number;
  session: string;
  admissionDate: string;
  photoUrl?: string;
  notes?: string;
  includeAdmissionFee: boolean;
  includeFirstMonthTuition: boolean;
  includeLabFee: boolean;
  discount: number;
  initialPaidAmount: number;
  paymentMethod: PaymentMethod;
  dueDate: string;
}

export interface BulkAdmitStudentItem extends AdmitStudentPayload {
  customStudentCode?: string;
}

const EMPTY_FINANCIALS = {
  invoices: [] as FeeInvoice[],
  totalBilled: 0,
  totalDiscount: 0,
  netBilled: 0,
  totalPaid: 0,
  totalDue: 0,
  pendingInvoiceCount: 0,
  overdueCount: 0,
};

const EMPTY_ATTENDANCE_STATS = {
  present: 0,
  absent: 0,
  late: 0,
  totalDays: 0,
  rate: 100,
};

export function useCollegeStore(authSession: AuthSession | null = null) {
  const initialBundle = useMemo(() => loadInitialState(), []);
  const [state, setState] = useState<CollegeState>(initialBundle.state);
  const [storageError, setStorageError] = useState<string | null>(initialBundle.loadError);
  const sessionKey = authSession
    ? `${authSession.user.role}:${authSession.user.id}:${authSession.token}`
    : null;
  const [hydratingFromServer, setHydratingFromServer] = useState(false);
  const [hydratedSessionKey, setHydratedSessionKey] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const authSessionRef = useRef(authSession);
  authSessionRef.current = authSession;
  const serverHydratedRef = useRef(false);
  const mutatedDuringHydrationRef = useRef(false);
  const pendingSyncOpsRef = useRef(0);
  const lastLocalSaveAtRef = useRef(0);
  const silentRefreshInFlightRef = useRef(false);
  const lastKnownVersionRef = useRef<number | null>(null);
  const lastKnownDbStampRef = useRef<string | null>(null);
  const skipNextSyncRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const syncChainRef = useRef<Promise<void>>(Promise.resolve());
  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const hasUnsavedLocalChanges = useCallback(
    () => pendingSyncOpsRef.current > 0 || syncTimerRef.current !== null,
    []
  );

  const dismissStorageError = useCallback(() => {
    setStorageError(null);
  }, []);

  const enqueueServerSync = useCallback((targetState: CollegeState, useKeepalive = false) => {
    const session = authSessionRef.current;
    if (!session || session.user.role === 'student') return Promise.resolve();

    pendingSyncOpsRef.current += 1;
    const run = syncChainRef.current
      .then(async () => {
        try {
          const body = JSON.stringify({ state: targetState });
          const allowKeepalive = useKeepalive && body.length <= 60_000;
          const res = await fetch('/api/college/state', {
            method: 'PUT',
            credentials: 'include',
            keepalive: allowKeepalive,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.token}`,
            },
            body,
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => ({}))) as { error?: string };
            setStorageError(
              payload.error || `Database sync failed (HTTP ${res.status}). Changes are kept locally.`
            );
          } else {
            lastLocalSaveAtRef.current = Date.now();
            setStorageError(null);
          }
        } catch {
          setStorageError('Unable to reach the database server; changes saved locally only.');
        }
      })
      .finally(() => {
        pendingSyncOpsRef.current = Math.max(0, pendingSyncOpsRef.current - 1);
      });

    syncChainRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const enqueueStudentPatchSync = useCallback((student: Student) => {
    const session = authSessionRef.current;
    if (!session || session.user.role !== 'admin') return Promise.resolve();

    pendingSyncOpsRef.current += 1;
    const run = syncChainRef.current
      .then(async () => {
        try {
          const body = JSON.stringify({ student });
          const res = await fetch(`/api/students/${encodeURIComponent(student.id)}`, {
            method: 'PATCH',
            credentials: 'include',
            keepalive: body.length <= 60_000,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.token}`,
            },
            body,
          });
          if (!res.ok) {
            const payload = (await res.json().catch(() => ({}))) as { error?: string };
            setStorageError(
              payload.error || `Failed to save student record to database (HTTP ${res.status}).`
            );
          } else {
            lastLocalSaveAtRef.current = Date.now();
            setStorageError(null);
          }
        } catch {
          setStorageError('Unable to reach database while saving student photo/profile.');
        }
      })
      .finally(() => {
        pendingSyncOpsRef.current = Math.max(0, pendingSyncOpsRef.current - 1);
      });

    syncChainRef.current = run.catch(() => undefined);
    return run;
  }, []);

  const reloadFromServer = useCallback(() => {
    mutatedDuringHydrationRef.current = false;
    setHydratedSessionKey(null);
    setReloadNonce((n) => n + 1);
  }, []);

  // Recover from IndexedDB backup if localStorage was cleared externally
  useEffect(() => {
    if (initialBundle.hadStored) return;
    let active = true;
    loadBackupFromIdb<unknown>(STORAGE_KEY).then((backup) => {
      if (
        !active ||
        !backup ||
        serverHydratedRef.current ||
        mutatedDuringHydrationRef.current ||
        hasUnsavedLocalChanges()
      ) {
        return;
      }
      const normalized = normalizeCollegeState(backup);
      if (normalized) {
        setState(normalized);
      }
    });
    return () => {
      active = false;
    };
  }, [initialBundle.hadStored, hasUnsavedLocalChanges]);

  // Hydrate authoritative state from backend / Supabase upon sign-in
  useEffect(() => {
    const session = authSessionRef.current;
    if (!session || !sessionKey) {
      serverHydratedRef.current = false;
      mutatedDuringHydrationRef.current = false;
      lastKnownVersionRef.current = null;
      lastKnownDbStampRef.current = null;
      setHydratingFromServer(false);
      setHydratedSessionKey(null);
      return;
    }

    let cancelled = false;
    serverHydratedRef.current = false;
    mutatedDuringHydrationRef.current = false;
    setHydratingFromServer(true);

    fetch(`/api/college/state?fresh=1&_t=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed to load college records'))))
      .then((data: { state?: unknown; source?: 'supabase' | 'memory'; schemaReady?: boolean }) => {
        if (cancelled) return;
        const normalized = normalizeCollegeState(data.state);

        // Never overwrite un-synced mutations made while initial hydration was in flight
        if (
          (mutatedDuringHydrationRef.current || hasUnsavedLocalChanges()) &&
          session.user.role !== 'student'
        ) {
          serverHydratedRef.current = true;
          void enqueueServerSync(latestStateRef.current);
        } else if (normalized && (data.source === 'supabase' || session.user.role === 'student')) {
          skipNextSyncRef.current = true;
          latestStateRef.current = normalized;
          setState(normalized);
          serverHydratedRef.current = true;
        } else {
          serverHydratedRef.current = true;
          if (
            data.source === 'memory' &&
            session.user.role === 'admin' &&
            (latestStateRef.current.students.length > 0 || latestStateRef.current.classes.length > 0) &&
            (normalized?.students.length ?? 0) === 0
          ) {
            void enqueueServerSync(latestStateRef.current);
          }
        }

        setHydratedSessionKey(sessionKey);
        setHydratingFromServer(false);

        // Capture initial sync version/dbStamp baseline for live cross-device change detection
        fetch(`/api/sync/version?_t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((v: { version?: number; dbStamp?: string | null } | null) => {
            if (cancelled || !v) return;
            if (typeof v.version === 'number') lastKnownVersionRef.current = v.version;
            if (typeof v.dbStamp === 'string') lastKnownDbStampRef.current = v.dbStamp;
          })
          .catch(() => undefined);
      })
      .catch(() => {
        if (!cancelled) {
          serverHydratedRef.current = true;
          if (
            (mutatedDuringHydrationRef.current || hasUnsavedLocalChanges()) &&
            session.user.role !== 'student'
          ) {
            void enqueueServerSync(latestStateRef.current);
          }
          setHydratedSessionKey(sessionKey);
          setHydratingFromServer(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionKey, reloadNonce, enqueueServerSync, hasUnsavedLocalChanges]);

  // Silent background refresh from server without showing loading screens or overwriting active local edits
  const silentRefreshFromServer = useCallback(async () => {
    const session = authSessionRef.current;
    if (!session || !serverHydratedRef.current) return;
    if (silentRefreshInFlightRef.current) return;
    if (session.user.role !== 'student' && hasUnsavedLocalChanges()) return;

    silentRefreshInFlightRef.current = true;
    try {
      const res = await fetch(`/api/college/state?fresh=1&_t=${Date.now()}`, {
        credentials: 'include',
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${session.token}`,
          'Cache-Control': 'no-cache',
          Pragma: 'no-cache',
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        state?: unknown;
        source?: 'supabase' | 'memory';
      };
      // Re-check after async fetch so a local edit started mid-fetch is never clobbered
      if (authSessionRef.current?.token !== session.token) return;
      if (session.user.role !== 'student' && hasUnsavedLocalChanges()) return;

      const normalized = normalizeCollegeState(data.state);
      if (!normalized) return;
      if (data.source !== 'supabase' && session.user.role !== 'student') return;

      if (JSON.stringify(normalized) === JSON.stringify(latestStateRef.current)) {
        return;
      }

      skipNextSyncRef.current = true;
      latestStateRef.current = normalized;
      setState(normalized);

      if (session.user.role !== 'student') {
        scheduleStorageWrite(STORAGE_KEY, normalized);
        void saveBackupToIdb(STORAGE_KEY, normalized);
      }
    } catch {
      // Non-fatal background revalidation failure
    } finally {
      silentRefreshInFlightRef.current = false;
    }
  }, [hasUnsavedLocalChanges]);

  // Automatic cross-device sync: SSE instant push + 5s lightweight dbStamp poll + focus/visibility/online triggers
  useEffect(() => {
    if (!sessionKey) return;
    let active = true;

    const checkVersionAndRefresh = async (forceRefreshOnVisible = false) => {
      if (!active || !serverHydratedRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (authSessionRef.current?.user.role !== 'student' && hasUnsavedLocalChanges()) return;

      try {
        const res = await fetch(`/api/sync/version?_t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
        });
        if (!res.ok || !active) return;
        const v = (await res.json()) as {
          version?: number;
          dbStamp?: string | null;
        };

        const versionChanged =
          typeof v.version === 'number' &&
          lastKnownVersionRef.current !== null &&
          v.version !== lastKnownVersionRef.current;
        const stampChanged =
          typeof v.dbStamp === 'string' &&
          lastKnownDbStampRef.current !== null &&
          v.dbStamp !== lastKnownDbStampRef.current;

        if (typeof v.version === 'number') lastKnownVersionRef.current = v.version;
        if (typeof v.dbStamp === 'string') lastKnownDbStampRef.current = v.dbStamp;

        if (versionChanged || stampChanged || forceRefreshOnVisible) {
          void silentRefreshFromServer();
        }
      } catch {
        // Ignore transient network failures
      }
    };

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        eventSource = new EventSource('/api/sync/events');
        eventSource.addEventListener('sync', (evt: MessageEvent) => {
          if (!active) return;
          try {
            const payload = JSON.parse(String(evt.data || '{}')) as {
              version?: number;
              scope?: string;
            };
            if (typeof payload.version !== 'number') return;
            const prev = lastKnownVersionRef.current;
            lastKnownVersionRef.current = payload.version;
            if (payload.scope === 'init') return;
            if (prev === payload.version) return;
            // Ignore echo from a save this exact browser tab just finished within 1.5s
            if (Date.now() - lastLocalSaveAtRef.current < 1500) return;
            void silentRefreshFromServer();
          } catch {
            // Ignore malformed SSE payload
          }
        });
      } catch {
        // Fallback to polling below
      }
    }

    const pollInterval = window.setInterval(() => {
      void checkVersionAndRefresh(false);
    }, 5000);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void checkVersionAndRefresh(true);
      }
    };
    const handleOnline = () => {
      void checkVersionAndRefresh(true);
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      window.clearInterval(pollInterval);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('online', handleOnline);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [sessionKey, hasUnsavedLocalChanges, silentRefreshFromServer]);

  // Debounced non-blocking local cache persistence (skipped for student-scoped subset)
  useEffect(() => {
    if (authSession?.user.role === 'student') return;
    scheduleStorageWrite(STORAGE_KEY, state, (res) => {
      if (!res.ok && res.error) {
        setStorageError(res.error);
      }
    });
    scheduleBackupToIdb(STORAGE_KEY, state);
  }, [state, authSession?.user.role]);

  // Debounced server / Supabase persistence for Admin & Teacher updates
  useEffect(() => {
    if (!authSession || authSession.user.role === 'student') return;
    if (!serverHydratedRef.current) return;

    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      return;
    }

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }

    const snapshot = state;
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void enqueueServerSync(snapshot);
    }, 120);

    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [state, authSession, enqueueServerSync]);

  const flushServerSync = useCallback(async () => {
    if (!authSessionRef.current || authSessionRef.current.user.role === 'student') {
      await syncChainRef.current;
      return;
    }
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
      await enqueueServerSync(latestStateRef.current, true);
      return;
    }
    await syncChainRef.current;
  }, [enqueueServerSync]);

  // Guarantee pending writes flush cleanly before tab close or refresh
  useEffect(() => {
    const handleFlush = () => {
      flushScheduledStorageWrite();
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
        void enqueueServerSync(latestStateRef.current, true);
      }
    };
    window.addEventListener('beforeunload', handleFlush);
    window.addEventListener('pagehide', handleFlush);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      window.removeEventListener('pagehide', handleFlush);
      flushScheduledStorageWrite();
    };
  }, [enqueueServerSync]);

  const classMap = useMemo(() => {
    const map = new Map<string, CollegeClass>();
    state.classes.forEach((c) => map.set(c.id, c));
    return map;
  }, [state.classes]);

  const studentMap = useMemo(() => {
    const map = new Map<string, Student>();
    state.students.forEach((s) => map.set(s.id, s));
    return map;
  }, [state.students]);

  // Precomputed O(1) financials cache across all students
  const financialsCacheMap = useMemo(() => {
    const grouped = new Map<string, FeeInvoice[]>();
    for (const inv of state.invoices) {
      const list = grouped.get(inv.studentId);
      if (list) {
        list.push(inv);
      } else {
        grouped.set(inv.studentId, [inv]);
      }
    }

    const resultMap = new Map<string, typeof EMPTY_FINANCIALS>();
    const todayStr = new Date().toISOString().slice(0, 10);

    grouped.forEach((studentInvoices, studentId) => {
      let totalBilled = 0;
      let totalDiscount = 0;
      let totalPaid = 0;
      let totalDue = 0;
      let overdueCount = 0;
      let pendingInvoiceCount = 0;

      for (const inv of studentInvoices) {
        totalBilled += inv.totalAmount;
        totalDiscount += inv.discount;
        totalPaid += inv.paidAmount;
        const due = getInvoiceDueAmount(inv);
        totalDue += due;
        if (due > 0) {
          pendingInvoiceCount += 1;
          if (inv.dueDate < todayStr) {
            overdueCount += 1;
          }
        }
      }

      resultMap.set(studentId, {
        invoices: studentInvoices,
        totalBilled,
        totalDiscount,
        netBilled: Math.max(0, totalBilled - totalDiscount),
        totalPaid,
        totalDue,
        pendingInvoiceCount,
        overdueCount,
      });
    });

    return resultMap;
  }, [state.invoices]);

  const getStudentFinancials = useCallback(
    (studentId: string) => financialsCacheMap.get(studentId) ?? EMPTY_FINANCIALS,
    [financialsCacheMap]
  );

  // Precomputed O(1) attendance stats cache across all students
  const attendanceStatsCacheMap = useMemo(() => {
    const counts = new Map<string, { present: number; absent: number; late: number }>();

    for (const rec of state.attendance) {
      const entries = rec.entries;
      for (const studentId in entries) {
        if (!Object.prototype.hasOwnProperty.call(entries, studentId)) continue;
        const status = entries[studentId];
        let bucket = counts.get(studentId);
        if (!bucket) {
          bucket = { present: 0, absent: 0, late: 0 };
          counts.set(studentId, bucket);
        }
        if (status === 'present') bucket.present += 1;
        else if (status === 'absent') bucket.absent += 1;
        else if (status === 'late') bucket.late += 1;
      }
    }

    const statsMap = new Map<string, typeof EMPTY_ATTENDANCE_STATS>();
    counts.forEach((b, studentId) => {
      const totalDays = b.present + b.absent + b.late;
      const rate =
        totalDays > 0 ? Math.round(((b.present + b.late * 0.5) / totalDays) * 100) : 100;
      statsMap.set(studentId, {
        present: b.present,
        absent: b.absent,
        late: b.late,
        totalDays,
        rate,
      });
    });

    return statsMap;
  }, [state.attendance]);

  const getStudentAttendanceStats = useCallback(
    (studentId: string) => attendanceStatsCacheMap.get(studentId) ?? EMPTY_ATTENDANCE_STATS,
    [attendanceStatsCacheMap]
  );

  const getNextReceiptNo = useCallback((existingTxns: FeeTransaction[]): string => {
    let maxSeq = 850 + existingTxns.length;
    const existingSet = new Set<string>();
    for (const txn of existingTxns) {
      existingSet.add(txn.receiptNo.toUpperCase());
      const m = txn.receiptNo.match(/(\d+)$/);
      if (m) {
        const parsedNum = Number(m[1]);
        if (Number.isFinite(parsedNum) && parsedNum > maxSeq) {
          maxSeq = parsedNum;
        }
      }
    }
    let nextSeq = maxSeq + 1;
    let candidate = `RCP-2026-${String(nextSeq).padStart(4, '0')}`;
    while (existingSet.has(candidate.toUpperCase())) {
      nextSeq += 1;
      candidate = `RCP-2026-${String(nextSeq).padStart(4, '0')}`;
    }
    return candidate;
  }, []);

  const admitStudent = useCallback(
    (
      payload: AdmitStudentPayload
    ): { student: Student; invoice: FeeInvoice | null; receipt: FeeTransaction | null } => {
      const safeRollNo = Math.max(1, Math.round(Number(payload.rollNo) || 1));
      const studentId = generateId('stu');
      const admissionYear = payload.admissionDate ? payload.admissionDate.slice(0, 4) : '2026';
      const yearTwoDigit = admissionYear.slice(-2);
      const baseCode = `${yearTwoDigit}${safeRollNo}`;
      const existingCodes = new Set(state.students.map((s) => s.studentCode.trim().toUpperCase()));
      let studentCode = baseCode;
      if (existingCodes.has(studentCode.toUpperCase())) {
        let suffix = 2;
        while (existingCodes.has(`${baseCode}-${suffix}`.toUpperCase())) {
          suffix += 1;
        }
        studentCode = `${baseCode}-${suffix}`;
      }

      const newStudent: Student = {
        id: studentId,
        studentCode,
        name: payload.name.trim(),
        fatherName: payload.fatherName.trim(),
        motherName: payload.motherName.trim(),
        phone: payload.phone.trim(),
        guardianPhone: payload.guardianPhone.trim(),
        email: payload.email.trim(),
        address: payload.address.trim(),
        dateOfBirth: payload.dateOfBirth,
        gender: payload.gender,
        bloodGroup: payload.bloodGroup,
        classId: payload.classId,
        section: payload.section,
        rollNo: safeRollNo,
        session: payload.session,
        admissionDate: payload.admissionDate,
        status: 'active',
        photoUrl: payload.photoUrl,
        notes: payload.notes?.trim(),
      };

      const cls = state.classes.find((c) => c.id === payload.classId);
      const matchedRule = resolveFeeRule(
        state.feeRules,
        payload.classId,
        payload.section,
        payload.session
      );
      const feeParts: string[] = [];
      let totalFee = 0;

      if (cls) {
        const admFee = matchedRule ? matchedRule.admissionFee : cls.admissionFee;
        const tuiFee = matchedRule ? matchedRule.monthlyTuition : cls.monthlyTuition;
        const labFee = matchedRule ? matchedRule.labFee : cls.labFee;

        if (payload.includeAdmissionFee) {
          totalFee += admFee;
          feeParts.push('Admission');
        }
        if (payload.includeFirstMonthTuition) {
          totalFee += tuiFee;
          feeParts.push('1st Month Tuition');
        }
        if (payload.includeLabFee && labFee > 0) {
          totalFee += labFee;
          feeParts.push('Lab');
        }
      }

      const discount = Math.max(0, Math.min(payload.discount || 0, totalFee));
      const netFee = Math.max(0, totalFee - discount);
      const paidNow = Math.max(0, Math.min(payload.initialPaidAmount || 0, netFee));

      let createdInvoice: FeeInvoice | null = null;
      let createdReceipt: FeeTransaction | null = null;

      if (totalFee > 0) {
        const status: FeeInvoice['status'] =
          paidNow >= netFee ? 'paid' : paidNow > 0 ? 'partial' : 'due';

        createdInvoice = {
          id: generateId('inv'),
          studentId,
          classId: payload.classId,
          title: `${feeParts.join(' & ')} Fee`,
          category: 'Admission',
          billingMonth: payload.admissionDate.slice(0, 7),
          totalAmount: totalFee,
          discount,
          paidAmount: paidNow,
          dueDate: payload.dueDate || payload.admissionDate,
          createdAt: payload.admissionDate,
          status,
        };

        if (paidNow > 0) {
          createdReceipt = {
            id: generateId('txn'),
            receiptNo: getNextReceiptNo(state.transactions),
            studentId,
            invoiceId: createdInvoice.id,
            invoiceTitle: createdInvoice.title,
            amountPaid: paidNow,
            paymentMethod: payload.paymentMethod,
            paidAt: payload.admissionDate,
            paidTime: formatCurrentTime(),
            collectedBy: 'Admission Counter',
            remarks: 'Initial payment during admission',
            feeSnapshot: {
              category: 'Admission',
              billingMonth: createdInvoice.billingMonth,
              grossAmount: totalFee,
              discount,
              previouslyPaid: 0,
              balanceAfter: Math.max(0, netFee - paidNow),
            },
          };
        }
      }

      const prev = latestStateRef.current;
      const nextState: CollegeState = {
        ...prev,
        students: [newStudent, ...prev.students],
        invoices: createdInvoice ? [createdInvoice, ...prev.invoices] : prev.invoices,
        transactions: createdReceipt ? [createdReceipt, ...prev.transactions] : prev.transactions,
      };
      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      if (authSessionRef.current?.user.role === 'admin') {
        scheduleStorageWrite(STORAGE_KEY, nextState, (res) => {
          if (!res.ok && res.error) {
            setStorageError(res.error);
          }
        });
        flushScheduledStorageWrite();
        void saveBackupToIdb(STORAGE_KEY, nextState);
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void enqueueServerSync(nextState);
      }

      return { student: newStudent, invoice: createdInvoice, receipt: createdReceipt };
    },
    [state.classes, state.feeRules, state.students, state.transactions, getNextReceiptNo, enqueueServerSync]
  );

  const admitStudentsBulk = useCallback(
    (
      items: BulkAdmitStudentItem[]
    ): { students: Student[]; invoices: FeeInvoice[]; receipts: FeeTransaction[] } => {
      if (items.length === 0) {
        return { students: [], invoices: [], receipts: [] };
      }

      const prev = latestStateRef.current;
      const existingCodes = new Set(
        prev.students.map((s) => s.studentCode.trim().toUpperCase())
      );
      const runningTxns = [...prev.transactions];
      const newStudents: Student[] = [];
      const newInvoices: FeeInvoice[] = [];
      const newReceipts: FeeTransaction[] = [];

      for (const payload of items) {
        const safeRollNo = Math.max(1, Math.round(Number(payload.rollNo) || 1));
        const studentId = generateId('stu');
        const admissionDate = payload.admissionDate || new Date().toISOString().slice(0, 10);
        const admissionYear = admissionDate.slice(0, 4);
        const yearTwoDigit = admissionYear.slice(-2);

        const requestedCode = payload.customStudentCode?.trim();
        const baseCode = requestedCode || `${yearTwoDigit}${safeRollNo}`;
        let studentCode = baseCode;
        if (existingCodes.has(studentCode.toUpperCase())) {
          let suffix = 2;
          while (existingCodes.has(`${baseCode}-${suffix}`.toUpperCase())) {
            suffix += 1;
          }
          studentCode = `${baseCode}-${suffix}`;
        }
        existingCodes.add(studentCode.toUpperCase());

        const newStudent: Student = {
          id: studentId,
          studentCode,
          name: payload.name.trim(),
          fatherName: payload.fatherName.trim(),
          motherName: payload.motherName.trim(),
          phone: payload.phone.trim(),
          guardianPhone: payload.guardianPhone.trim(),
          email: payload.email.trim(),
          address: payload.address.trim(),
          dateOfBirth: payload.dateOfBirth,
          gender: payload.gender,
          bloodGroup: payload.bloodGroup,
          classId: payload.classId,
          section: payload.section,
          rollNo: safeRollNo,
          session: payload.session,
          admissionDate,
          status: 'active',
          photoUrl: payload.photoUrl,
          notes: payload.notes?.trim(),
        };
        newStudents.push(newStudent);

        const cls = prev.classes.find((c) => c.id === payload.classId);
        const matchedRule = resolveFeeRule(
          prev.feeRules,
          payload.classId,
          payload.section,
          payload.session
        );
        const feeParts: string[] = [];
        let totalFee = 0;

        if (cls) {
          const admFee = matchedRule ? matchedRule.admissionFee : cls.admissionFee;
          const tuiFee = matchedRule ? matchedRule.monthlyTuition : cls.monthlyTuition;
          const labFee = matchedRule ? matchedRule.labFee : cls.labFee;

          if (payload.includeAdmissionFee) {
            totalFee += admFee;
            feeParts.push('Admission');
          }
          if (payload.includeFirstMonthTuition) {
            totalFee += tuiFee;
            feeParts.push('1st Month Tuition');
          }
          if (payload.includeLabFee && labFee > 0) {
            totalFee += labFee;
            feeParts.push('Lab');
          }
        }

        const discount = Math.max(0, Math.min(payload.discount || 0, totalFee));
        const netFee = Math.max(0, totalFee - discount);
        const paidNow = Math.max(0, Math.min(payload.initialPaidAmount || 0, netFee));

        if (totalFee > 0) {
          const status: FeeInvoice['status'] =
            paidNow >= netFee ? 'paid' : paidNow > 0 ? 'partial' : 'due';

          const createdInvoice: FeeInvoice = {
            id: generateId('inv'),
            studentId,
            classId: payload.classId,
            title: `${feeParts.join(' & ')} Fee`,
            category: 'Admission',
            billingMonth: admissionDate.slice(0, 7),
            totalAmount: totalFee,
            discount,
            paidAmount: paidNow,
            dueDate: payload.dueDate || admissionDate,
            createdAt: admissionDate,
            status,
          };
          newInvoices.push(createdInvoice);

          if (paidNow > 0) {
            const createdReceipt: FeeTransaction = {
              id: generateId('txn'),
              receiptNo: getNextReceiptNo(runningTxns),
              studentId,
              invoiceId: createdInvoice.id,
              invoiceTitle: createdInvoice.title,
              amountPaid: paidNow,
              paymentMethod: payload.paymentMethod,
              paidAt: admissionDate,
              paidTime: formatCurrentTime(),
              collectedBy: 'Bulk Admission Import',
              remarks: 'Initial payment during bulk admission',
              feeSnapshot: {
                category: 'Admission',
                billingMonth: createdInvoice.billingMonth,
                grossAmount: totalFee,
                discount,
                previouslyPaid: 0,
                balanceAfter: Math.max(0, netFee - paidNow),
              },
            };
            runningTxns.push(createdReceipt);
            newReceipts.push(createdReceipt);
          }
        }
      }

      const nextState: CollegeState = {
        ...prev,
        students: [...newStudents, ...prev.students],
        invoices: newInvoices.length > 0 ? [...newInvoices, ...prev.invoices] : prev.invoices,
        transactions:
          newReceipts.length > 0 ? [...newReceipts, ...prev.transactions] : prev.transactions,
      };

      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      if (authSessionRef.current?.user.role === 'admin') {
        scheduleStorageWrite(STORAGE_KEY, nextState, (res) => {
          if (!res.ok && res.error) {
            setStorageError(res.error);
          }
        });
        flushScheduledStorageWrite();
        void saveBackupToIdb(STORAGE_KEY, nextState);
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void enqueueServerSync(nextState);
      }

      return { students: newStudents, invoices: newInvoices, receipts: newReceipts };
    },
    [getNextReceiptNo, enqueueServerSync]
  );

  const updateStudent = useCallback(
    (studentId: string, patch: Partial<Student>) => {
      const prev = latestStateRef.current;
      let updatedStudent: Student | null = null;
      const nextState: CollegeState = {
        ...prev,
        students: prev.students.map((s) => {
          if (s.id !== studentId) return s;
          updatedStudent = { ...s, ...patch };
          return updatedStudent;
        }),
      };
      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      if (authSessionRef.current?.user.role === 'admin' && updatedStudent) {
        scheduleStorageWrite(STORAGE_KEY, nextState, (res) => {
          if (!res.ok && res.error) {
            setStorageError(res.error);
          }
        });
        flushScheduledStorageWrite();
        void saveBackupToIdb(STORAGE_KEY, nextState);
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void enqueueStudentPatchSync(updatedStudent);
      }
    },
    [enqueueStudentPatchSync]
  );

  const deleteStudent = useCallback(
    (studentId: string) => {
      const prev = latestStateRef.current;
      const nextState: CollegeState = {
        ...prev,
        students: prev.students.filter((s) => s.id !== studentId),
        invoices: prev.invoices.filter((inv) => inv.studentId !== studentId),
        transactions: prev.transactions.filter((txn) => txn.studentId !== studentId),
      };
      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      if (authSessionRef.current?.user.role === 'admin') {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void enqueueServerSync(nextState);
      }
    },
    [enqueueServerSync]
  );

  const enrollStudentFace = useCallback(
    async (
      studentId: string,
      faceDescriptor: number[] | null
    ): Promise<{
      ok: boolean;
      syncedToSupabase?: boolean;
      error?: string;
      missingFaceColumns?: boolean;
    }> => {
      const prev = latestStateRef.current;
      const target = prev.students.find((s) => s.id === studentId);
      if (!target) {
        return { ok: false, error: 'Student not found.' };
      }

      const enrolledAt = faceDescriptor ? new Date().toISOString() : undefined;
      const compactDescriptor = faceDescriptor
        ? faceDescriptor.map((n) => Number(Number(n).toFixed(6)))
        : undefined;

      const updatedStudent: Student = {
        ...target,
        faceDescriptor: compactDescriptor,
        faceEnrolledAt: compactDescriptor ? enrolledAt : undefined,
      };

      const nextState: CollegeState = {
        ...prev,
        students: prev.students.map((s) => (s.id === studentId ? updatedStudent : s)),
      };

      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      scheduleStorageWrite(STORAGE_KEY, nextState, (res) => {
        if (!res.ok && res.error) {
          setStorageError(res.error);
        }
      });
      flushScheduledStorageWrite();
      void saveBackupToIdb(STORAGE_KEY, nextState);

      const session = authSessionRef.current;
      if (!session || session.user.role !== 'admin') {
        return { ok: true, syncedToSupabase: false };
      }

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      pendingSyncOpsRef.current += 1;
      try {
        const res = await fetch(
          `/api/students/${encodeURIComponent(updatedStudent.id)}/face`,
          {
            method: 'PATCH',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.token}`,
            },
            body: JSON.stringify({
              faceDescriptor: compactDescriptor ?? null,
              faceEnrolledAt: enrolledAt ?? null,
            }),
          }
        );
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          syncedToSupabase?: boolean;
          error?: string;
          missingFaceColumns?: boolean;
        };
        if (!res.ok) {
          const errMsg =
            payload.error ||
            `Failed to save student face data to database (HTTP ${res.status}).`;
          setStorageError(errMsg);
          return {
            ok: false,
            error: errMsg,
            missingFaceColumns: Boolean(payload.missingFaceColumns),
          };
        }
        lastLocalSaveAtRef.current = Date.now();
        setStorageError(null);
        return { ok: true, syncedToSupabase: Boolean(payload.syncedToSupabase) };
      } catch {
        const errMsg = 'Unable to reach server while saving student face template.';
        setStorageError(errMsg);
        return { ok: false, error: errMsg };
      } finally {
        pendingSyncOpsRef.current = Math.max(0, pendingSyncOpsRef.current - 1);
      }
    },
    []
  );

  const markFaceAttendanceFast = useCallback(
    async (
      date: string,
      classId: string,
      section: string,
      studentId: string,
      status: AttendanceStatus
    ): Promise<{ ok: boolean; syncedToSupabase?: boolean; error?: string }> => {
      const recordId = `${date}_${classId}_${section}`;
      const now = new Date().toISOString();
      const prev = latestStateRef.current;
      const idx = prev.attendance.findIndex((r) => r.id === recordId);

      const nextAttendance =
        idx === -1
          ? [
              ...prev.attendance,
              {
                id: recordId,
                date,
                classId,
                section,
                entries: { [studentId]: status },
                updatedAt: now,
              },
            ]
          : prev.attendance.map((rec, i) =>
              i === idx
                ? {
                    ...rec,
                    entries: {
                      ...rec.entries,
                      [studentId]: status,
                    },
                    updatedAt: now,
                  }
                : rec
            );

      const nextState: CollegeState = {
        ...prev,
        attendance: nextAttendance,
      };

      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      scheduleStorageWrite(STORAGE_KEY, nextState);
      void saveBackupToIdb(STORAGE_KEY, nextState);

      const session = authSessionRef.current;
      if (!session || session.user.role === 'student') {
        return { ok: true, syncedToSupabase: false };
      }

      pendingSyncOpsRef.current += 1;
      try {
        const res = await fetch('/api/attendance/face-mark', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({
            date,
            classId,
            section,
            studentId,
            status,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          syncedToSupabase?: boolean;
          error?: string;
        };
        if (!res.ok) {
          const errMsg =
            payload.error ||
            `Failed to save face attendance (HTTP ${res.status}).`;
          setStorageError(errMsg);
          return { ok: false, error: errMsg };
        }
        lastLocalSaveAtRef.current = Date.now();
        setStorageError(null);
        return { ok: true, syncedToSupabase: Boolean(payload.syncedToSupabase) };
      } catch {
        const errMsg =
          'Network error saving face attendance; stored locally for retry.';
        setStorageError(errMsg);
        return { ok: false, error: errMsg };
      } finally {
        pendingSyncOpsRef.current = Math.max(0, pendingSyncOpsRef.current - 1);
      }
    },
    []
  );

  const markAttendance = useCallback(
    (
      date: string,
      classId: string,
      section: string,
      studentId: string,
      status: AttendanceStatus
    ) => {
      const recordId = `${date}_${classId}_${section}`;
      setState((prev) => {
        const idx = prev.attendance.findIndex((r) => r.id === recordId);
        const now = new Date().toISOString();
        if (idx === -1) {
          return {
            ...prev,
            attendance: [
              ...prev.attendance,
              {
                id: recordId,
                date,
                classId,
                section,
                entries: { [studentId]: status },
                updatedAt: now,
              },
            ],
          };
        }
        const updated = [...prev.attendance];
        updated[idx] = {
          ...updated[idx],
          entries: {
            ...updated[idx].entries,
            [studentId]: status,
          },
          updatedAt: now,
        };
        return { ...prev, attendance: updated };
      });
    },
    []
  );

  const markBulkAttendance = useCallback(
    (
      date: string,
      classId: string,
      section: string,
      studentIds: string[],
      status: AttendanceStatus
    ) => {
      const recordId = `${date}_${classId}_${section}`;
      setState((prev) => {
        const idx = prev.attendance.findIndex((r) => r.id === recordId);
        const now = new Date().toISOString();
        const nextEntries: Record<string, AttendanceStatus> =
          idx !== -1 ? { ...prev.attendance[idx].entries } : {};
        studentIds.forEach((id) => {
          nextEntries[id] = status;
        });
        if (idx === -1) {
          return {
            ...prev,
            attendance: [
              ...prev.attendance,
              {
                id: recordId,
                date,
                classId,
                section,
                entries: nextEntries,
                updatedAt: now,
              },
            ],
          };
        }
        const updated = [...prev.attendance];
        updated[idx] = {
          ...updated[idx],
          entries: nextEntries,
          updatedAt: now,
        };
        return { ...prev, attendance: updated };
      });
    },
    []
  );

  const collectPayment = useCallback(
    (params: {
      studentId: string;
      invoiceId: string;
      amountPaid: number;
      paymentMethod: PaymentMethod;
      paidAt: string;
      remarks?: string;
    }): FeeTransaction | null => {
      const targetInv = state.invoices.find((i) => i.id === params.invoiceId);
      if (!targetInv) return null;

      const remaining = getInvoiceDueAmount(targetInv);
      const validAmount = Math.max(0, Math.min(params.amountPaid, remaining));
      if (validAmount <= 0) return null;

      const prevPaid = targetInv.paidAmount;
      const netAmount = getInvoiceNetAmount(targetInv);
      const newReceipt: FeeTransaction = {
        id: generateId('txn'),
        receiptNo: getNextReceiptNo(state.transactions),
        studentId: params.studentId,
        invoiceId: params.invoiceId,
        invoiceTitle: targetInv.title,
        amountPaid: validAmount,
        paymentMethod: params.paymentMethod,
        paidAt: params.paidAt,
        paidTime: formatCurrentTime(),
        collectedBy: 'Accounts Desk',
        remarks: params.remarks?.trim() || undefined,
        feeSnapshot: {
          category: targetInv.category,
          billingMonth: targetInv.billingMonth,
          grossAmount: targetInv.totalAmount,
          discount: targetInv.discount,
          previouslyPaid: prevPaid,
          balanceAfter: Math.max(0, netAmount - (prevPaid + validAmount)),
        },
      };

      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) => {
          if (inv.id !== params.invoiceId) return inv;
          const nextPaid = inv.paidAmount + validAmount;
          const net = getInvoiceNetAmount(inv);
          const nextStatus: FeeInvoice['status'] =
            nextPaid >= net ? 'paid' : nextPaid > 0 ? 'partial' : 'due';
          return {
            ...inv,
            paidAmount: nextPaid,
            status: nextStatus,
          };
        }),
        transactions: [newReceipt, ...prev.transactions],
      }));

      return newReceipt;
    },
    [state.invoices, state.transactions, getNextReceiptNo]
  );

  const createFeeInvoiceAndOptionalPay = useCallback(
    (params: {
      studentId: string;
      classId: string;
      title: string;
      category: FeeCategory;
      billingMonth: string;
      totalAmount: number;
      discount: number;
      dueDate: string;
      payNowAmount: number;
      paymentMethod: PaymentMethod;
      paidAt: string;
      remarks?: string;
    }): { invoice: FeeInvoice; receipt: FeeTransaction | null } => {
      const total = Math.max(0, params.totalAmount);
      const discount = Math.max(0, Math.min(params.discount || 0, total));
      const net = Math.max(0, total - discount);
      const paidNow = Math.max(0, Math.min(params.payNowAmount || 0, net));
      const status: FeeInvoice['status'] =
        paidNow >= net ? 'paid' : paidNow > 0 ? 'partial' : 'due';

      const invoice: FeeInvoice = {
        id: generateId('inv'),
        studentId: params.studentId,
        classId: params.classId,
        title: params.title.trim(),
        category: params.category,
        billingMonth: params.billingMonth,
        totalAmount: total,
        discount,
        paidAmount: paidNow,
        dueDate: params.dueDate,
        createdAt: params.paidAt,
        status,
      };

      let receipt: FeeTransaction | null = null;
      if (paidNow > 0) {
        receipt = {
          id: generateId('txn'),
          receiptNo: getNextReceiptNo(state.transactions),
          studentId: params.studentId,
          invoiceId: invoice.id,
          invoiceTitle: invoice.title,
          amountPaid: paidNow,
          paymentMethod: params.paymentMethod,
          paidAt: params.paidAt,
          paidTime: formatCurrentTime(),
          collectedBy: 'Accounts Desk',
          remarks: params.remarks?.trim() || undefined,
          feeSnapshot: {
            category: params.category,
            billingMonth: params.billingMonth,
            grossAmount: total,
            discount,
            previouslyPaid: 0,
            balanceAfter: Math.max(0, net - paidNow),
          },
        };
      }

      setState((prev) => ({
        ...prev,
        invoices: [invoice, ...prev.invoices],
        transactions: receipt ? [receipt, ...prev.transactions] : prev.transactions,
      }));

      return { invoice, receipt };
    },
    [state.transactions, getNextReceiptNo]
  );

  const generateMonthlyTuitionForClass = useCallback(
    (classId: string, billingMonth: string, dueDate: string, includeLab: boolean): number => {
      const cls = state.classes.find((c) => c.id === classId);
      if (!cls) return 0;

      const activeStudents = state.students.filter(
        (s) => s.classId === classId && s.status === 'active'
      );

      const newInvoices: FeeInvoice[] = [];
      const monthLabel = new Date(`${billingMonth}-01T00:00:00`).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      });

      for (const stu of activeStudents) {
        const alreadyBilled = state.invoices.some(
          (inv) =>
            inv.studentId === stu.id &&
            inv.category === 'Tuition' &&
            inv.billingMonth === billingMonth
        );
        if (alreadyBilled) continue;

        const rule = resolveFeeRule(state.feeRules, classId, stu.section, stu.session);
        const monthlyAmt = rule ? rule.monthlyTuition : cls.monthlyTuition;
        const labAmt = rule ? rule.labFee : cls.labFee;
        const amount = monthlyAmt + (includeLab ? labAmt : 0);
        newInvoices.push({
          id: generateId('inv'),
          studentId: stu.id,
          classId,
          title: includeLab
            ? `${monthLabel} Tuition & Lab Fee`
            : `${monthLabel} Tuition Fee`,
          category: 'Tuition',
          billingMonth,
          totalAmount: amount,
          discount: 0,
          paidAmount: 0,
          dueDate,
          createdAt: '2026-12-01',
          status: 'due',
        });
      }

      if (newInvoices.length > 0) {
        setState((prev) => ({
          ...prev,
          invoices: [...newInvoices, ...prev.invoices],
        }));
      }

      return newInvoices.length;
    },
    [state.classes, state.feeRules, state.invoices, state.students]
  );

  const collectMultiplePayments = useCallback(
    (params: {
      studentId: string;
      items: {
        invoiceId: string;
        waiverAmount: number;
        lateFineAmount: number;
        amountPaid: number;
      }[];
      paymentMethod: PaymentMethod;
      paidAt: string;
      remarks?: string;
    }): FeeTransaction | null => {
      if (params.items.length === 0) return null;

      const updatesMap = new Map<
        string,
        {
          nextTotalAmount: number;
          nextDiscount: number;
          nextPaidAmount: number;
          nextStatus: FeeInvoice['status'];
          nextLateFineApplied: number;
        }
      >();
      const lineItems: FeeTransactionLineItem[] = [];
      let totalPaidSum = 0;

      for (const item of params.items) {
        const inv = state.invoices.find((i) => i.id === item.invoiceId);
        if (!inv || inv.studentId !== params.studentId) continue;

        const currentDue = getInvoiceDueAmount(inv);
        if (currentDue <= 0) continue;

        const lateFine = Math.max(0, Math.round(item.lateFineAmount || 0));
        const maxWaivable = currentDue + lateFine;
        const waiver = Math.max(0, Math.min(Math.round(item.waiverAmount || 0), maxWaivable));
        const nextTotalAmount = inv.totalAmount + lateFine;
        const nextDiscount = inv.discount + waiver;
        const nextNet = Math.max(0, nextTotalAmount - nextDiscount);
        const maxPayable = Math.max(0, nextNet - inv.paidAmount);
        const validPaid = Math.max(0, Math.min(Math.round(item.amountPaid || 0), maxPayable));

        if (validPaid <= 0 && waiver <= 0 && lateFine <= 0) continue;

        const nextPaidAmount = inv.paidAmount + validPaid;
        const balanceAfter = Math.max(0, nextNet - nextPaidAmount);
        const nextStatus: FeeInvoice['status'] =
          balanceAfter === 0 ? 'paid' : nextPaidAmount > 0 ? 'partial' : 'due';

        updatesMap.set(inv.id, {
          nextTotalAmount,
          nextDiscount,
          nextPaidAmount,
          nextStatus,
          nextLateFineApplied: (inv.lateFineApplied ?? 0) + lateFine,
        });

        totalPaidSum += validPaid;

        lineItems.push({
          invoiceId: inv.id,
          title: inv.title,
          category: inv.category,
          billingMonth: inv.billingMonth,
          grossAmount: inv.totalAmount,
          discountBefore: inv.discount,
          waiverAppliedNow: waiver,
          lateFineAdded: lateFine,
          previouslyPaid: inv.paidAmount,
          paidNow: validPaid,
          balanceAfter,
        });
      }

      if (lineItems.length === 0) return null;

      const firstItem = lineItems[0];
      const summaryTitle =
        lineItems.length === 1
          ? firstItem.title
          : `${firstItem.title} + ${lineItems.length - 1} more`;

      const newReceipt: FeeTransaction = {
        id: generateId('txn'),
        receiptNo: getNextReceiptNo(state.transactions),
        studentId: params.studentId,
        invoiceId: firstItem.invoiceId,
        invoiceTitle: summaryTitle,
        amountPaid: totalPaidSum,
        paymentMethod: params.paymentMethod,
        paidAt: params.paidAt,
        paidTime: formatCurrentTime(),
        collectedBy: 'Accounts Desk',
        remarks: params.remarks?.trim() || undefined,
        feeSnapshot:
          lineItems.length === 1
            ? {
                category: firstItem.category,
                billingMonth: firstItem.billingMonth,
                grossAmount: firstItem.grossAmount + firstItem.lateFineAdded,
                discount: firstItem.discountBefore + firstItem.waiverAppliedNow,
                previouslyPaid: firstItem.previouslyPaid,
                balanceAfter: firstItem.balanceAfter,
              }
            : undefined,
        lineItems,
      };

      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) => {
          const patch = updatesMap.get(inv.id);
          if (!patch) return inv;
          return {
            ...inv,
            totalAmount: patch.nextTotalAmount,
            discount: patch.nextDiscount,
            paidAmount: patch.nextPaidAmount,
            status: patch.nextStatus,
            lateFineApplied: patch.nextLateFineApplied,
          };
        }),
        transactions: [newReceipt, ...prev.transactions],
      }));

      return newReceipt;
    },
    [state.invoices, state.transactions, getNextReceiptNo]
  );

  const saveFeeRule = useCallback((rule: FeeRule) => {
    setState((prev) => {
      const exists = prev.feeRules.some((r) => r.id === rule.id);
      if (exists) {
        return {
          ...prev,
          feeRules: prev.feeRules.map((r) => (r.id === rule.id ? rule : r)),
        };
      }
      return {
        ...prev,
        feeRules: [rule, ...prev.feeRules],
      };
    });
  }, []);

  const deleteFeeRule = useCallback((ruleId: string) => {
    setState((prev) => ({
      ...prev,
      feeRules: prev.feeRules.filter((r) => r.id !== ruleId),
    }));
  }, []);

  const applyFeeRuleBilling = useCallback(
    (params: {
      classId: string;
      section: string;
      academicYear: string;
      category: FeeCategory;
      title: string;
      amount: number;
      billingMonth: string;
      dueDate: string;
    }): number => {
      if (params.amount <= 0) return 0;

      const matchingStudents = state.students.filter((stu) => {
        if (stu.status !== 'active') return false;
        if (params.classId !== 'all' && stu.classId !== params.classId) return false;
        if (params.section !== 'all' && stu.section !== params.section) return false;
        if (params.academicYear !== 'all' && stu.session !== params.academicYear) return false;
        return true;
      });

      const newInvoices: FeeInvoice[] = [];
      for (const stu of matchingStudents) {
        const duplicate = state.invoices.some(
          (inv) =>
            inv.studentId === stu.id &&
            inv.category === params.category &&
            inv.billingMonth === params.billingMonth &&
            inv.title.toLowerCase() === params.title.trim().toLowerCase()
        );
        if (duplicate) continue;

        newInvoices.push({
          id: generateId('inv'),
          studentId: stu.id,
          classId: stu.classId,
          title: params.title.trim(),
          category: params.category,
          billingMonth: params.billingMonth,
          totalAmount: Math.round(params.amount),
          discount: 0,
          paidAmount: 0,
          dueDate: params.dueDate,
          createdAt: '2026-12-01',
          status: 'due',
        });
      }

      if (newInvoices.length > 0) {
        setState((prev) => ({
          ...prev,
          invoices: [...newInvoices, ...prev.invoices],
        }));
      }
      return newInvoices.length;
    },
    [state.invoices, state.students]
  );

  const saveClass = useCallback((cls: CollegeClass) => {
    setState((prev) => {
      const exists = prev.classes.some((c) => c.id === cls.id);
      const nextClasses = exists
        ? prev.classes.map((c) => (c.id === cls.id ? cls : c))
        : [...prev.classes, cls];

      const assignedYear = cls.academicYear?.trim();
      let nextSettings = prev.settings;
      if (assignedYear) {
        const currentYears = prev.settings.academicYears ?? [];
        const hasYear = currentYears.some((y) => y.name === assignedYear);
        if (!hasYear) {
          const baseList: AcademicYearConfig[] =
            currentYears.length > 0
              ? currentYears
              : [
                  {
                    id: generateId('ay'),
                    name: prev.settings.academicSession || '2026-2027',
                    isCurrent: true,
                    status: 'active',
                    createdAt: new Date().toISOString(),
                  },
                ];
          const stillMissing = !baseList.some((y) => y.name === assignedYear);
          nextSettings = {
            ...prev.settings,
            academicYears: stillMissing
              ? [
                  ...baseList,
                  {
                    id: generateId('ay'),
                    name: assignedYear,
                    isCurrent: assignedYear === prev.settings.academicSession,
                    status:
                      assignedYear === prev.settings.academicSession
                        ? 'active'
                        : 'upcoming',
                    createdAt: new Date().toISOString(),
                  },
                ]
              : baseList,
          };
        }
      }

      return {
        ...prev,
        classes: nextClasses,
        settings: nextSettings,
      };
    });
  }, []);

  const deleteClass = useCallback((classId: string, reassignToClassId?: string) => {
    setState((prev) => {
      const targetClass = reassignToClassId
        ? prev.classes.find((c) => c.id === reassignToClassId)
        : undefined;

      const updatedStudents = targetClass
        ? prev.students.map((s) =>
            s.classId === classId
              ? {
                  ...s,
                  classId: targetClass.id,
                  section: targetClass.sections.includes(s.section)
                    ? s.section
                    : targetClass.sections[0] ?? 'A',
                }
              : s
          )
        : prev.students.filter((s) => s.classId !== classId);

      const remainingStudentIds = new Set(updatedStudents.map((s) => s.id));

      return {
        ...prev,
        classes: prev.classes.filter((c) => c.id !== classId),
        feeRules: prev.feeRules.filter((r) => r.classId !== classId),
        students: updatedStudents,
        invoices: prev.invoices.filter((inv) => remainingStudentIds.has(inv.studentId)),
      };
    });
  }, []);

  const promoteStudents = useCallback(
    (params: {
      studentIds: string[];
      targetClassId: string | 'GRADUATE';
      targetSection: string; // specific section or 'keep'
      targetSession: string;
      rollMode: 'keep' | 'sequential';
      startingRollNo?: number;
      sourceClassId?: string;
      sourceYear?: string;
      activateTargetYear?: boolean;
    }): number => {
      const idSet = new Set(params.studentIds);
      if (idSet.size === 0) return 0;

      setState((prev) => {
        const targetYear =
          params.targetSession.trim() || prev.settings.academicSession || '2027-2028';
        const firstMatchedStudent = prev.students.find((s) => idSet.has(s.id));
        const resolvedSourceClassId =
          params.sourceClassId || firstMatchedStudent?.classId || '';
        const sourceClass = prev.classes.find((c) => c.id === resolvedSourceClassId);
        const fromYear =
          params.sourceYear?.trim() ||
          sourceClass?.academicYear ||
          firstMatchedStudent?.session ||
          prev.settings.academicSession;

        const existingYears: AcademicYearConfig[] =
          prev.settings.academicYears && prev.settings.academicYears.length > 0
            ? prev.settings.academicYears
            : [
                {
                  id: generateId('ay'),
                  name: prev.settings.academicSession || '2026-2027',
                  isCurrent: true,
                  status: 'active',
                  createdAt: new Date().toISOString(),
                },
              ];

        const hasTargetYear = existingYears.some((y) => y.name === targetYear);
        const yearsWithTarget: AcademicYearConfig[] = hasTargetYear
          ? existingYears
          : [
              ...existingYears,
              {
                id: generateId('ay'),
                name: targetYear,
                isCurrent: Boolean(params.activateTargetYear),
                status: params.activateTargetYear ? 'active' : 'upcoming',
                createdAt: new Date().toISOString(),
              },
            ];

        const finalYears: AcademicYearConfig[] = params.activateTargetYear
          ? yearsWithTarget.map((y) => ({
              ...y,
              isCurrent: y.name === targetYear,
              status:
                y.name === targetYear
                  ? 'active'
                  : y.isCurrent
                    ? 'closed'
                    : y.status,
            }))
          : yearsWithTarget;

        const targetClass =
          params.targetClassId === 'GRADUATE'
            ? undefined
            : prev.classes.find((c) => c.id === params.targetClassId);

        if (params.targetClassId !== 'GRADUATE' && !targetClass) {
          return prev;
        }

        let movedCount = 0;

        if (params.targetClassId === 'GRADUATE') {
          const updated = prev.students.map((stu) => {
            if (!idSet.has(stu.id)) return stu;
            movedCount += 1;
            return {
              ...stu,
              status: 'graduated' as const,
              session: targetYear,
            };
          });

          const promoLog: ClassPromotionLog = {
            id: generateId('promo'),
            fromClassId: resolvedSourceClassId || 'unknown',
            fromClassName: sourceClass?.name ?? 'Previous Class',
            fromYear,
            toClassId: 'GRADUATE',
            toClassName: 'Graduated (Pass Out)',
            toYear: targetYear,
            studentCount: movedCount,
            promotedAt: new Date().toISOString(),
          };

          return {
            ...prev,
            students: updated,
            settings: {
              ...prev.settings,
              academicSession: params.activateTargetYear
                ? targetYear
                : prev.settings.academicSession,
              academicYears: finalYears,
              promotionLogs: [
                promoLog,
                ...(prev.settings.promotionLogs ?? []),
              ].slice(0, 100),
            },
          };
        }

        // Sort selected students by current rollNo so sequential assignment is orderly
        const orderedSelectedIds = prev.students
          .filter((s) => idSet.has(s.id))
          .sort((a, b) => a.rollNo - b.rollNo)
          .map((s) => s.id);

        const nextRollMap = new Map<string, number>();
        if (params.rollMode === 'sequential') {
          let cursor = Math.max(1, params.startingRollNo ?? 1);
          orderedSelectedIds.forEach((id) => {
            nextRollMap.set(id, cursor);
            cursor += 1;
          });
        }

        const updatedStudents = prev.students.map((stu) => {
          if (!idSet.has(stu.id)) return stu;
          movedCount += 1;

          const resolvedSection =
            params.targetSection === 'keep'
              ? targetClass!.sections.includes(stu.section)
                ? stu.section
                : targetClass!.sections[0] ?? 'A'
              : params.targetSection;

          return {
            ...stu,
            classId: targetClass!.id,
            section: resolvedSection,
            session: targetYear,
            rollNo:
              params.rollMode === 'sequential'
                ? nextRollMap.get(stu.id) ?? stu.rollNo
                : stu.rollNo,
            status: 'active' as const,
          };
        });

        const promoLog: ClassPromotionLog = {
          id: generateId('promo'),
          fromClassId: resolvedSourceClassId || 'unknown',
          fromClassName: sourceClass?.name ?? 'Previous Class',
          fromYear,
          toClassId: targetClass!.id,
          toClassName: targetClass!.name,
          toYear: targetYear,
          studentCount: movedCount,
          promotedAt: new Date().toISOString(),
        };

        return {
          ...prev,
          students: updatedStudents,
          settings: {
            ...prev.settings,
            academicSession: params.activateTargetYear
              ? targetYear
              : prev.settings.academicSession,
            academicYears: finalYears,
            promotionLogs: [
              promoLog,
              ...(prev.settings.promotionLogs ?? []),
            ].slice(0, 100),
          },
        };
      });

      return params.studentIds.length;
    },
    []
  );

  const saveCustomFeeHead = useCallback((customFee: CustomFeeHead) => {
    setState((prev) => {
      const exists = prev.customFeeHeads.some((f) => f.id === customFee.id);
      if (exists) {
        return {
          ...prev,
          customFeeHeads: prev.customFeeHeads.map((f) =>
            f.id === customFee.id ? customFee : f
          ),
        };
      }
      return {
        ...prev,
        customFeeHeads: [customFee, ...prev.customFeeHeads],
      };
    });
  }, []);

  const deleteCustomFeeHead = useCallback((customFeeId: string) => {
    setState((prev) => ({
      ...prev,
      customFeeHeads: prev.customFeeHeads.filter((f) => f.id !== customFeeId),
    }));
  }, []);

  const saveExam = useCallback((exam: ExamConfig) => {
    setState((prev) => {
      const exists = prev.exams.some((ex) => ex.id === exam.id);
      if (exists) {
        return {
          ...prev,
          exams: prev.exams.map((ex) => (ex.id === exam.id ? exam : ex)),
        };
      }
      return {
        ...prev,
        exams: [exam, ...prev.exams],
      };
    });
  }, []);

  const deleteExam = useCallback((examId: string) => {
    setState((prev) => ({
      ...prev,
      exams: prev.exams.filter((ex) => ex.id !== examId),
    }));
  }, []);

  const saveQuestionPaper = useCallback((paper: QuestionPaper) => {
    setState((prev) => {
      const current = prev.questionPapers ?? [];
      const exists = current.some((p) => p.id === paper.id);
      return {
        ...prev,
        questionPapers: exists
          ? current.map((p) => (p.id === paper.id ? paper : p))
          : [paper, ...current],
      };
    });
  }, []);

  const deleteQuestionPaper = useCallback((paperId: string) => {
    setState((prev) => ({
      ...prev,
      questionPapers: (prev.questionPapers ?? []).filter((p) => p.id !== paperId),
    }));
  }, []);

  const saveTeacher = useCallback((teacher: Teacher) => {
    setState((prev) => {
      const exists = prev.teachers.some((t) => t.id === teacher.id);
      if (exists) {
        return {
          ...prev,
          teachers: prev.teachers.map((t) => (t.id === teacher.id ? teacher : t)),
        };
      }
      return {
        ...prev,
        teachers: [teacher, ...prev.teachers],
      };
    });
  }, []);

  const deleteTeacher = useCallback((teacherId: string) => {
    setState((prev) => ({
      ...prev,
      teachers: prev.teachers.filter((t) => t.id !== teacherId),
    }));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<CollegeSettings>) => {
      const nextState: CollegeState = {
        ...latestStateRef.current,
        settings: { ...latestStateRef.current.settings, ...patch },
      };
      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      if (authSessionRef.current && authSessionRef.current.user.role === 'admin') {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
          syncTimerRef.current = null;
        }
        void enqueueServerSync(nextState);
      }
    },
    [enqueueServerSync]
  );

  const saveWebsiteSettings = useCallback(
    async (
      patch: Partial<CollegeSettings>
    ): Promise<{
      ok: boolean;
      syncedToSupabase?: boolean;
      error?: string;
      missingWebsiteColumn?: boolean;
    }> => {
      const mergedSettings: CollegeSettings = {
        ...latestStateRef.current.settings,
        ...patch,
      };
      const nextState: CollegeState = {
        ...latestStateRef.current,
        settings: mergedSettings,
      };
      if (!serverHydratedRef.current) {
        mutatedDuringHydrationRef.current = true;
      }
      skipNextSyncRef.current = true;
      latestStateRef.current = nextState;
      setState(nextState);

      const session = authSessionRef.current;
      if (!session || session.user.role !== 'admin') {
        return { ok: false, error: 'Admin login required to save website settings.' };
      }

      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      pendingSyncOpsRef.current += 1;
      try {
        const res = await fetch('/api/college/website-config', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ settings: mergedSettings }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          syncedToSupabase?: boolean;
          error?: string;
          missingWebsiteColumn?: boolean;
        };
        if (!res.ok) {
          const errMsg =
            payload.error || `Failed to save website settings (HTTP ${res.status}).`;
          setStorageError(errMsg);
          return {
            ok: false,
            error: errMsg,
            missingWebsiteColumn: Boolean(payload.missingWebsiteColumn),
          };
        }
        lastLocalSaveAtRef.current = Date.now();
        setStorageError(null);
        return { ok: true, syncedToSupabase: Boolean(payload.syncedToSupabase) };
      } catch {
        const errMsg = 'Unable to reach server while saving website banner and settings.';
        setStorageError(errMsg);
        return { ok: false, error: errMsg };
      } finally {
        pendingSyncOpsRef.current = Math.max(0, pendingSyncOpsRef.current - 1);
      }
    },
    []
  );

  const resetDemoData = useCallback(() => {
    appCache.clear();
    void clearAllCaches();
    mutatedDuringHydrationRef.current = false;
    skipNextSyncRef.current = true;
    latestStateRef.current = INITIAL_COLLEGE_STATE;
    setState(INITIAL_COLLEGE_STATE);
    setStorageError(null);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_COLLEGE_STATE));
    } catch {
      // Handled gracefully
    }
    if (authSession?.user.role === 'admin') {
      void fetch('/api/college/reset', {
        method: 'POST',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${authSession.token}`,
        },
      }).catch(() => {
        // Ignore reset sync failure
      });
    }
  }, [authSession]);

  return {
    state,
    storageError,
    hydratingFromServer:
      Boolean(sessionKey) && (hydratingFromServer || hydratedSessionKey !== sessionKey),
    reloadFromServer,
    dismissStorageError,
    classMap,
    studentMap,
    getStudentFinancials,
    getStudentAttendanceStats,
    admitStudent,
    admitStudentsBulk,
    updateStudent,
    enrollStudentFace,
    deleteStudent,
    markAttendance,
    markFaceAttendanceFast,
    markBulkAttendance,
    collectPayment,
    collectMultiplePayments,
    createFeeInvoiceAndOptionalPay,
    generateMonthlyTuitionForClass,
    saveFeeRule,
    deleteFeeRule,
    applyFeeRuleBilling,
    saveCustomFeeHead,
    deleteCustomFeeHead,
    saveExam,
    deleteExam,
    saveQuestionPaper,
    deleteQuestionPaper,
    saveClass,
    deleteClass,
    promoteStudents,
    saveTeacher,
    deleteTeacher,
    updateSettings,
    saveWebsiteSettings,
    flushServerSync,
    resetDemoData,
  };
}
