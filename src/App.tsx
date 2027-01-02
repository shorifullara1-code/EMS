import {
  Suspense,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpenCheck,
  ClipboardList,
  CreditCard,
  Database,
  FileBarChart2,
  FilePenLine,
  Globe,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageSquareText,
  ScanFace,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { SectionErrorBoundary } from './components/ErrorBoundary';
import { LoginView } from './components/LoginView';
import type { LoginOptionTarget } from './components/PublicWebsiteView';
import { ScrollingNoticeTicker } from './components/ScrollingNoticeTicker';
import { SectionPageSkeleton } from './components/SectionPageSkeleton';
import { useCollegeStore } from './hooks/useCollegeStore';
import {
  AttendanceStatus,
  AuthSession,
  CollegeSettings,
  FeeTransaction,
  NavTab,
  PublicWebsiteData,
  SmsStatusPublic,
  Student,
  Teacher,
  UserRole,
} from './types/college';
import { getCachedViewState, setCachedViewState } from './utils/cacheManager';
import { formatMoney, getInvoiceDueAmount } from './utils/formatters';
import { lazyWithRetry } from './utils/lazyWithRetry';
import {
  AppToastTone,
  DEFAULT_ABSENT_SMS_TEMPLATE,
  DEFAULT_DUE_SMS_TEMPLATE,
  DEFAULT_FEE_PAID_SMS_TEMPLATE,
  DEFAULT_LATE_SMS_TEMPLATE,
  emitAppToast,
  fetchSmsStatus,
  formatAbsentSmsMessage,
  formatCurrentTime12h,
  formatCutoffTime12h,
  formatFeePaidSmsMessage,
  formatLateSmsMessage,
  getBdTodayIsoDate,
  getStudentPreferredPhone,
  isAfterCutoffTime,
  registerSmsAuthTokenGetter,
  saveSmsConfig,
  sendSMS,
  subscribeAppToast,
} from './utils/smsService';
import { PromoteStudentsModal } from './components/PromoteStudentsModal';
import { ReceiptModal } from './components/ReceiptModal';

// Section module loaders shared by lazy views, hover prefetching, and idle warmup
const loadOverviewView = () =>
  import('./components/OverviewView').then((m) => ({ default: m.OverviewView }));
const loadAdmissionsView = () =>
  import('./components/AdmissionsView').then((m) => ({ default: m.AdmissionsView }));
const loadAdmissionPageView = () =>
  import('./components/AdmissionPageView').then((m) => ({ default: m.AdmissionPageView }));
const loadStudentLookupView = () =>
  import('./components/StudentLookupView').then((m) => ({ default: m.StudentLookupView }));
const loadClassRegisterView = () =>
  import('./components/ClassRegisterView').then((m) => ({ default: m.ClassRegisterView }));
const loadAttendanceSheetView = () =>
  import('./components/AttendanceSheetView').then((m) => ({
    default: m.AttendanceSheetView,
  }));
const loadFaceAttendanceView = () =>
  import('./components/FaceAttendanceView').then((m) => ({
    default: m.FaceAttendanceView,
  }));
const loadExamManagementView = () =>
  import('./components/ExamManagementView').then((m) => ({
    default: m.ExamManagementView,
  }));
const loadQuestionMakerView = () =>
  import('./components/QuestionMakerView').then((m) => ({
    default: m.QuestionMakerView,
  }));
const loadIdCardGeneratorView = () =>
  import('./components/IdCardGeneratorView').then((m) => ({
    default: m.IdCardGeneratorView,
  }));
const loadCertificatesView = () =>
  import('./components/CertificatesView').then((m) => ({
    default: m.CertificatesView,
  }));
const loadFeeCollectionView = () =>
  import('./components/FeeCollectionView').then((m) => ({ default: m.FeeCollectionView }));
const loadFeeCollectionReportsView = () =>
  import('./components/FeeCollectionReportsView').then((m) => ({
    default: m.FeeCollectionReportsView,
  }));
const loadFeesSetupView = () =>
  import('./components/FeesSetupView').then((m) => ({ default: m.FeesSetupView }));
const loadDueTrackerView = () =>
  import('./components/DueTrackerView').then((m) => ({ default: m.DueTrackerView }));
const loadSmsCenterView = () =>
  import('./components/SmsCenterView').then((m) => ({ default: m.SmsCenterView }));
const loadClassesSetupView = () =>
  import('./components/ClassesSetupView').then((m) => ({ default: m.ClassesSetupView }));
const loadNotificationsAdminView = () =>
  import('./components/NotificationsAdminView').then((m) => ({
    default: m.NotificationsAdminView,
  }));
const loadStudentPortalView = () =>
  import('./components/StudentPortalView').then((m) => ({ default: m.StudentPortalView }));
const loadBackupManagementView = () =>
  import('./components/BackupManagementView').then((m) => ({
    default: m.BackupManagementView,
  }));
const loadSecurityFirewallView = () =>
  import('./components/SecurityFirewallView').then((m) => ({
    default: m.SecurityFirewallView,
  }));
const loadWebsiteControlView = () =>
  import('./components/WebsiteControlView').then((m) => ({
    default: m.WebsiteControlView,
  }));
const loadPublicWebsiteView = () =>
  import('./components/PublicWebsiteView').then((m) => ({
    default: m.PublicWebsiteView,
  }));

const SECTION_LOADERS: Partial<Record<NavTab, () => Promise<unknown>>> = {
  overview: loadOverviewView,
  admissions: loadAdmissionsView,
  'new-admission': loadAdmissionPageView,
  'student-lookup': loadStudentLookupView,
  register: loadClassRegisterView,
  sheet: loadAttendanceSheetView,
  'face-attendance': loadFaceAttendanceView,
  exams: loadExamManagementView,
  'question-maker': loadQuestionMakerView,
  'id-cards': loadIdCardGeneratorView,
  certificates: loadCertificatesView,
  fees: loadFeeCollectionView,
  'fee-reports': loadFeeCollectionReportsView,
  'fees-setup': loadFeesSetupView,
  dues: loadDueTrackerView,
  'sms-center': loadSmsCenterView,
  notifications: loadNotificationsAdminView,
  'website-control': loadWebsiteControlView,
  security: loadSecurityFirewallView,
  backup: loadBackupManagementView,
  setup: loadClassesSetupView,
};

const prefetchedTabs = new Set<NavTab>();
function prefetchTabChunk(tab: NavTab): void {
  if (prefetchedTabs.has(tab)) return;
  const loader = SECTION_LOADERS[tab];
  if (!loader) return;
  prefetchedTabs.add(tab);
  void loader().catch(() => {
    prefetchedTabs.delete(tab);
  });
}

// Separate code-split section pages — loaded on demand OR warmed in background
const OverviewView = lazyWithRetry(loadOverviewView);
const AdmissionsView = lazyWithRetry(loadAdmissionsView);
const AdmissionPageView = lazyWithRetry(loadAdmissionPageView);
const StudentLookupView = lazyWithRetry(loadStudentLookupView);
const ClassRegisterView = lazyWithRetry(loadClassRegisterView);
const AttendanceSheetView = lazyWithRetry(loadAttendanceSheetView);
const FaceAttendanceView = lazyWithRetry(loadFaceAttendanceView);
const ExamManagementView = lazyWithRetry(loadExamManagementView);
const QuestionMakerView = lazyWithRetry(loadQuestionMakerView);
const IdCardGeneratorView = lazyWithRetry(loadIdCardGeneratorView);
const CertificatesView = lazyWithRetry(loadCertificatesView);
const FeeCollectionView = lazyWithRetry(loadFeeCollectionView);
const FeeCollectionReportsView = lazyWithRetry(loadFeeCollectionReportsView);
const FeesSetupView = lazyWithRetry(loadFeesSetupView);
const DueTrackerView = lazyWithRetry(loadDueTrackerView);
const SmsCenterView = lazyWithRetry(loadSmsCenterView);
const ClassesSetupView = lazyWithRetry(loadClassesSetupView);
const NotificationsAdminView = lazyWithRetry(loadNotificationsAdminView);
const StudentPortalView = lazyWithRetry(loadStudentPortalView);
const BackupManagementView = lazyWithRetry(loadBackupManagementView);
const SecurityFirewallView = lazyWithRetry(loadSecurityFirewallView);
const WebsiteControlView = lazyWithRetry(loadWebsiteControlView);
const PublicWebsiteView = lazyWithRetry(loadPublicWebsiteView);
const BulkAdmissionModal = lazyWithRetry(() =>
  import('./components/BulkAdmissionModal').then((m) => ({
    default: m.BulkAdmissionModal,
  }))
);

const NAV_ITEMS: {
  id: NavTab;
  path: string;
  label: string;
  icon: typeof LayoutDashboard;
  accentClass: string;
}[] = [
  {
    id: 'overview',
    path: '/overview',
    label: 'Overview',
    icon: LayoutDashboard,
    accentClass: 'text-indigo-300 bg-indigo-500/15',
  },
  {
    id: 'admissions',
    path: '/admissions',
    label: 'Admissions',
    icon: Users,
    accentClass: 'text-sky-300 bg-sky-500/15',
  },
  {
    id: 'new-admission',
    path: '/new-admission',
    label: 'New Admission',
    icon: UserPlus,
    accentClass: 'text-cyan-300 bg-cyan-500/15',
  },
  {
    id: 'student-lookup',
    path: '/student-lookup',
    label: 'Student Lookup',
    icon: Search,
    accentClass: 'text-teal-300 bg-teal-500/15',
  },
  {
    id: 'register',
    path: '/register',
    label: 'Class Register',
    icon: BookOpenCheck,
    accentClass: 'text-violet-300 bg-violet-500/15',
  },
  {
    id: 'sheet',
    path: '/attendance-sheet',
    label: 'Attendance Sheet',
    icon: ClipboardList,
    accentClass: 'text-emerald-300 bg-emerald-500/15',
  },
  {
    id: 'face-attendance',
    path: '/face-attendance',
    label: 'Face Attendance',
    icon: ScanFace,
    accentClass: 'text-cyan-300 bg-cyan-500/15',
  },
  {
    id: 'exams',
    path: '/exams',
    label: 'Exam & Admit',
    icon: GraduationCap,
    accentClass: 'text-purple-300 bg-purple-500/15',
  },
  {
    id: 'question-maker',
    path: '/question-maker',
    label: 'Question Maker',
    icon: FilePenLine,
    accentClass: 'text-amber-300 bg-amber-500/15',
  },
  {
    id: 'id-cards',
    path: '/id-cards',
    label: 'ID Cards',
    icon: IdCard,
    accentClass: 'text-sky-300 bg-sky-500/15',
  },
  {
    id: 'certificates',
    path: '/certificates',
    label: 'Certificates',
    icon: ScrollText,
    accentClass: 'text-amber-300 bg-amber-500/15',
  },
  {
    id: 'fees',
    path: '/fees',
    label: 'Fee Collection',
    icon: CreditCard,
    accentClass: 'text-emerald-300 bg-emerald-500/15',
  },
  {
    id: 'fee-reports',
    path: '/fee-reports',
    label: 'Collection Reports',
    icon: FileBarChart2,
    accentClass: 'text-teal-300 bg-teal-500/15',
  },
  {
    id: 'fees-setup',
    path: '/fees-setup',
    label: 'Fees Setup',
    icon: SlidersHorizontal,
    accentClass: 'text-amber-300 bg-amber-500/15',
  },
  {
    id: 'dues',
    path: '/dues',
    label: 'Due Tracker',
    icon: AlertCircle,
    accentClass: 'text-rose-300 bg-rose-500/15',
  },
  {
    id: 'sms-center',
    path: '/sms',
    label: 'SMS & Alerts',
    icon: MessageSquareText,
    accentClass: 'text-cyan-300 bg-cyan-500/15',
  },
  {
    id: 'notifications',
    path: '/notifications',
    label: 'Notifications',
    icon: Megaphone,
    accentClass: 'text-orange-300 bg-orange-500/15',
  },
  {
    id: 'website-control',
    path: '/website-control',
    label: 'Website Control',
    icon: Globe,
    accentClass: 'text-blue-300 bg-blue-500/15',
  },
  {
    id: 'security',
    path: '/security',
    label: 'Security Firewall',
    icon: ShieldCheck,
    accentClass: 'text-emerald-300 bg-emerald-500/15',
  },
  {
    id: 'backup',
    path: '/backup',
    label: 'Backup',
    icon: Database,
    accentClass: 'text-emerald-300 bg-emerald-500/15',
  },
  {
    id: 'setup',
    path: '/setup',
    label: 'Classes & Setup',
    icon: Settings,
    accentClass: 'text-slate-300 bg-slate-500/20',
  },
];

function resolveTabFromUrl(): NavTab {
  if (typeof window === 'undefined') return 'overview';
  const pathname = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const matched = NAV_ITEMS.find((item) => item.path === pathname);
  if (matched) return matched.id;
  if (pathname === '/') {
    return getCachedViewState<NavTab>('active_tab', 'overview');
  }
  return 'overview';
}

export default function App() {
  // Session verified via HttpOnly cookie + held in React state memory (never localStorage/sessionStorage)
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [publicView, setPublicView] = useState<'website' | 'login'>('website');
  const [selectedLoginRole, setSelectedLoginRole] = useState<UserRole>('student');
  const [loginContext, setLoginContext] = useState<LoginOptionTarget>('student');
  const [publicBranding, setPublicBranding] = useState<
    (Partial<CollegeSettings> & { publicData?: PublicWebsiteData }) | null
  >(null);

  const lastBrandingVersionRef = useRef<number | null>(null);
  const lastBrandingStampRef = useRef<string | null>(null);

  const loadPublicBranding = useCallback(() => {
    fetch(`/api/college/branding?_t=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data:
            | (Partial<CollegeSettings> & {
                source?: string;
                publicData?: PublicWebsiteData;
              })
            | null
        ) => {
          if (data) {
            setPublicBranding((prev) => {
              try {
                if (prev && JSON.stringify(prev) === JSON.stringify(data)) {
                  return prev;
                }
              } catch {
                // Fallback to updating state
              }
              return data;
            });
          }
        }
      )
      .catch(() => {
        // Fallback to local state settings
      });
  }, []);

  useEffect(() => {
    let active = true;
    loadPublicBranding();
    fetch(`/api/auth/me?_t=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache',
        Pragma: 'no-cache',
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<AuthSession> | null) => {
        if (active && data?.token && data?.user) {
          setAuthSession({ token: data.token, user: data.user });
        }
      })
      .catch(() => {
        // No active session cookie
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, [loadPublicBranding]);

  // Auto-refresh public website banners, notices, exam routines & counts across devices
  useEffect(() => {
    if (authSession) return;
    let active = true;

    const checkBrandingVersion = async (forceRefresh = false) => {
      if (!active) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/api/sync/version?_t=${Date.now()}`, {
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
        });
        if (!res.ok || !active) return;
        const v = (await res.json()) as {
          brandingVersion?: number;
          brandingStamp?: string | null;
        };
        const verChanged =
          typeof v.brandingVersion === 'number' &&
          lastBrandingVersionRef.current !== null &&
          v.brandingVersion !== lastBrandingVersionRef.current;
        const stampChanged =
          typeof v.brandingStamp === 'string' &&
          lastBrandingStampRef.current !== null &&
          v.brandingStamp !== lastBrandingStampRef.current;

        if (typeof v.brandingVersion === 'number') {
          lastBrandingVersionRef.current = v.brandingVersion;
        }
        if (typeof v.brandingStamp === 'string') {
          lastBrandingStampRef.current = v.brandingStamp;
        }

        if (verChanged || stampChanged || forceRefresh) {
          loadPublicBranding();
        }
      } catch {
        // Ignore transient network failures
      }
    };

    void checkBrandingVersion(false);

    let eventSource: EventSource | null = null;
    if (typeof EventSource !== 'undefined') {
      try {
        eventSource = new EventSource('/api/sync/events');
        eventSource.addEventListener('sync', (evt: MessageEvent) => {
          if (!active) return;
          try {
            const payload = JSON.parse(String(evt.data || '{}')) as {
              brandingVersion?: number;
              scope?: string;
            };
            if (typeof payload.brandingVersion !== 'number') return;
            const prev = lastBrandingVersionRef.current;
            lastBrandingVersionRef.current = payload.brandingVersion;
            if (payload.scope === 'init') return;
            if (prev === payload.brandingVersion) return;
            loadPublicBranding();
          } catch {
            // Ignore malformed SSE payload
          }
        });
      } catch {
        // Fallback to polling below
      }
    }

    const pollTimer = window.setInterval(() => {
      void checkBrandingVersion(false);
    }, 8000);

    const handleVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void checkBrandingVersion(true);
      }
    };
    const handleOnline = () => {
      void checkBrandingVersion(true);
    };

    window.addEventListener('focus', handleVisible);
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('online', handleOnline);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      window.removeEventListener('focus', handleVisible);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('online', handleOnline);
      if (eventSource) {
        eventSource.close();
      }
    };
  }, [authSession, loadPublicBranding]);

  const {
    state,
    storageError,
    hydratingFromServer,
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
    markAttendance,
    markFaceAttendanceFast,
    markBulkAttendance,
    collectMultiplePayments,
    createFeeInvoiceAndOptionalPay,
    generateMonthlyTuitionForClass,
    saveFeeRule,
    deleteFeeRule,
    saveCustomFeeHead,
    deleteCustomFeeHead,
    saveExam,
    deleteExam,
    saveQuestionPaper,
    deleteQuestionPaper,
    applyFeeRuleBilling,
    saveClass,
    deleteClass,
    promoteStudents,
    saveTeacher,
    deleteTeacher,
    updateSettings,
    saveWebsiteSettings,
    flushServerSync,
    resetDemoData,
  } = useCollegeStore(authSession);

  const [activeTab, setActiveTab] = useState<NavTab>(resolveTabFromUrl);
  const [visitedTabs, setVisitedTabs] = useState<Set<NavTab>>(() => new Set([resolveTabFromUrl()]));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  // Cross-view navigation selections
  const [selectedRegisterClassId, setSelectedRegisterClassId] = useState<string | undefined>(
    undefined
  );
  const [feeCollectorStudentId, setFeeCollectorStudentId] = useState<string | null>(null);

  // Full-screen sub-page selections & modals
  const [returnTab, setReturnTab] = useState<NavTab | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [profileStudentId, setProfileStudentId] = useState<string | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<FeeTransaction | null>(null);
  const [promoteModalOpen, setPromoteModalOpen] = useState(false);
  const [promoteFromClassId, setPromoteFromClassId] = useState<string | undefined>(undefined);
  const [bulkAdmissionModalOpen, setBulkAdmissionModalOpen] = useState(false);
  const [globalToast, setGlobalToast] = useState('');
  const [globalToastTone, setGlobalToastTone] = useState<AppToastTone>('success');
  const [smsStatus, setSmsStatus] = useState<SmsStatusPublic>({
    configured: false,
    autoLateSmsEnabled: true,
    autoAbsentSmsEnabled: true,
    autoFeePaidSmsEnabled: true,
    lateTemplate: DEFAULT_LATE_SMS_TEMPLATE,
    absentTemplate: DEFAULT_ABSENT_SMS_TEMPLATE,
    dueTemplate: DEFAULT_DUE_SMS_TEMPLATE,
    feePaidTemplate: DEFAULT_FEE_PAID_SMS_TEMPLATE,
    smsFooter: '',
    lateEntryCutoffTime: '',
  });
  const toastTimerRef = useRef<number | null>(null);
  const lastDirSyncSignatureRef = useRef<string>('');
  const smsStatusSeqRef = useRef<number>(0);

  const showToast = useCallback((message: string, tone: AppToastTone = 'success') => {
    setGlobalToast(message);
    setGlobalToastTone(tone);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setGlobalToast('');
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    registerSmsAuthTokenGetter(() => authSession?.token);
  }, [authSession?.token]);

  useEffect(() => {
    return subscribeAppToast((event) => {
      showToast(event.message, event.tone);
    });
  }, [showToast]);

  const refreshSmsStatus = useCallback(async () => {
    if (!authSession || authSession.user.role === 'student') return;
    const reqId = ++smsStatusSeqRef.current;
    const status = await fetchSmsStatus(authSession.token);
    if (status && reqId === smsStatusSeqRef.current) {
      setSmsStatus(status);
    }
  }, [authSession]);

  useEffect(() => {
    void refreshSmsStatus();
  }, [refreshSmsStatus]);

  useEffect(() => {
    if (
      activeTab === 'face-attendance' ||
      activeTab === 'register' ||
      activeTab === 'sheet'
    ) {
      void refreshSmsStatus();
    }
  }, [activeTab, refreshSmsStatus]);

  const handleToggleAutoLateSms = useCallback(async () => {
    if (!authSession || authSession.user.role !== 'admin') return;
    const nextVal = !smsStatus.autoLateSmsEnabled;
    setSmsStatus((prev) => ({ ...prev, autoLateSmsEnabled: nextVal }));
    const res = await saveSmsConfig({ autoLateSmsEnabled: nextVal }, authSession.token);
    if (!res.ok) {
      setSmsStatus((prev) => ({ ...prev, autoLateSmsEnabled: !nextVal }));
      emitAppToast(res.error, 'error');
      return;
    }
    setSmsStatus({
      configured: Boolean(
        res.config.hasApiKey &&
          res.config.endpointUrl &&
          (!res.config.endpointUrl.toLowerCase().includes('cloudwavebd.com') ||
            res.config.hasApiSecret)
      ),
      autoLateSmsEnabled: res.config.autoLateSmsEnabled,
      autoAbsentSmsEnabled: res.config.autoAbsentSmsEnabled,
      autoFeePaidSmsEnabled: res.config.autoFeePaidSmsEnabled,
      lateTemplate: res.config.lateTemplate,
      absentTemplate: res.config.absentTemplate,
      dueTemplate: res.config.dueTemplate,
      feePaidTemplate: res.config.feePaidTemplate,
      smsFooter: res.config.smsFooter,
      lateEntryCutoffTime: res.config.lateEntryCutoffTime || '',
    });
    emitAppToast(
      `Auto Late Attendance SMS turned ${nextVal ? 'ON' : 'OFF'}.`,
      nextVal ? 'success' : 'info'
    );
  }, [authSession, smsStatus.autoLateSmsEnabled]);

  const handleToggleAutoAbsentSms = useCallback(async () => {
    if (!authSession || authSession.user.role !== 'admin') return;
    const nextVal = !smsStatus.autoAbsentSmsEnabled;
    setSmsStatus((prev) => ({ ...prev, autoAbsentSmsEnabled: nextVal }));
    const res = await saveSmsConfig({ autoAbsentSmsEnabled: nextVal }, authSession.token);
    if (!res.ok) {
      setSmsStatus((prev) => ({ ...prev, autoAbsentSmsEnabled: !nextVal }));
      emitAppToast(res.error, 'error');
      return;
    }
    setSmsStatus({
      configured: Boolean(
        res.config.hasApiKey &&
          res.config.endpointUrl &&
          (!res.config.endpointUrl.toLowerCase().includes('cloudwavebd.com') ||
            res.config.hasApiSecret)
      ),
      autoLateSmsEnabled: res.config.autoLateSmsEnabled,
      autoAbsentSmsEnabled: res.config.autoAbsentSmsEnabled,
      autoFeePaidSmsEnabled: res.config.autoFeePaidSmsEnabled,
      lateTemplate: res.config.lateTemplate,
      absentTemplate: res.config.absentTemplate,
      dueTemplate: res.config.dueTemplate,
      feePaidTemplate: res.config.feePaidTemplate,
      smsFooter: res.config.smsFooter,
      lateEntryCutoffTime: res.config.lateEntryCutoffTime || '',
    });
    emitAppToast(
      `Auto Absent Attendance SMS turned ${nextVal ? 'ON' : 'OFF'}.`,
      nextVal ? 'success' : 'info'
    );
  }, [authSession, smsStatus.autoAbsentSmsEnabled]);

  const handleToggleAutoFeePaidSms = useCallback(async () => {
    if (!authSession || authSession.user.role !== 'admin') return;
    const nextVal = !smsStatus.autoFeePaidSmsEnabled;
    setSmsStatus((prev) => ({ ...prev, autoFeePaidSmsEnabled: nextVal }));
    const res = await saveSmsConfig({ autoFeePaidSmsEnabled: nextVal }, authSession.token);
    if (!res.ok) {
      setSmsStatus((prev) => ({ ...prev, autoFeePaidSmsEnabled: !nextVal }));
      emitAppToast(res.error, 'error');
      return;
    }
    setSmsStatus({
      configured: Boolean(
        res.config.hasApiKey &&
          res.config.endpointUrl &&
          (!res.config.endpointUrl.toLowerCase().includes('cloudwavebd.com') ||
            res.config.hasApiSecret)
      ),
      autoLateSmsEnabled: res.config.autoLateSmsEnabled,
      autoAbsentSmsEnabled: res.config.autoAbsentSmsEnabled,
      autoFeePaidSmsEnabled: res.config.autoFeePaidSmsEnabled,
      lateTemplate: res.config.lateTemplate,
      absentTemplate: res.config.absentTemplate,
      dueTemplate: res.config.dueTemplate,
      feePaidTemplate: res.config.feePaidTemplate,
      smsFooter: res.config.smsFooter,
      lateEntryCutoffTime: res.config.lateEntryCutoffTime || '',
    });
    emitAppToast(
      `Auto Fee Payment SMS turned ${nextVal ? 'ON' : 'OFF'}.`,
      nextVal ? 'success' : 'info'
    );
  }, [authSession, smsStatus.autoFeePaidSmsEnabled]);

  const maybeSendAutoFeePaidSms = useCallback(
    (studentId: string, receipt: FeeTransaction | null, remainingDueAfter: number) => {
      if (!receipt || receipt.amountPaid <= 0 || !smsStatus.autoFeePaidSmsEnabled) return;
      const stu = studentMap.get(studentId);
      if (!stu) return;
      const phone = getStudentPreferredPhone(stu);
      if (!phone) {
        emitAppToast(
          `Fee SMS skipped: no guardian or student phone saved for ${stu.name}.`,
          'info'
        );
        return;
      }

      void (async () => {
        let activeStatus = smsStatus;
        if (!activeStatus.configured) {
          const fresh = await fetchSmsStatus(authSession?.token);
          if (fresh) {
            activeStatus = fresh;
            smsStatusSeqRef.current += 1;
            setSmsStatus(fresh);
          }
        }
        if (!activeStatus.autoFeePaidSmsEnabled) return;
        if (!activeStatus.configured) {
          emitAppToast(
            'Fee SMS not sent: configure your SMS API Key & Secret in SMS Settings.',
            'error'
          );
          return;
        }

        emitAppToast(`Sending fee payment SMS to ${stu.name} (${phone})...`, 'info');
        const msg = formatFeePaidSmsMessage(activeStatus.feePaidTemplate, stu, {
          paidAmount: receipt.amountPaid,
          remainingDue: remainingDueAfter,
          receiptNo: receipt.receiptNo,
          dateStr: receipt.paidAt,
          timeStr: formatCurrentTime12h(),
          title: receipt.invoiceTitle,
          schoolName: state.settings.collegeName,
        });
        await sendSMS(phone, msg, {
          type: 'fee',
          recipientName: stu.name,
          authToken: authSession?.token,
        });
      })();
    },
    [smsStatus, studentMap, authSession?.token, state.settings.collegeName]
  );

  const maybeSendAutoAdmissionWelcomeSms = useCallback(
    (student: Student, receipt?: FeeTransaction | null) => {
      const phone = getStudentPreferredPhone(student);
      if (!phone) {
        emitAppToast(
          `Admission SMS skipped: no guardian or student phone saved for ${student.name}.`,
          'info'
        );
        return;
      }

      void (async () => {
        let activeStatus = smsStatus;
        const fresh = await fetchSmsStatus(authSession?.token);
        if (fresh) {
          activeStatus = fresh;
          smsStatusSeqRef.current += 1;
          setSmsStatus(fresh);
        }
        if (activeStatus.autoAdmissionSmsEnabled === false) return;
        if (!activeStatus.configured) {
          emitAppToast(
            'Admission SMS not sent: configure your SMS API Key & Secret in SMS Settings.',
            'error'
          );
          return;
        }

        const cls = classMap.get(student.classId);
        const classLabel = cls
          ? `${cls.name}${student.section ? ` (${student.section})` : ''}`
          : student.section
          ? `Section ${student.section}`
          : 'Assigned Class';
        const schoolName =
          activeStatus.smsFooter?.trim() || state.settings.collegeName || 'Our Institution';
        const dateStr = student.admissionDate || getBdTodayIsoDate();
        const timeStr = formatCurrentTime12h();
        const paidPart =
          receipt && receipt.amountPaid > 0
            ? ` Fee Paid: ${Math.round(receipt.amountPaid).toLocaleString('en-US')} BDT (Receipt: ${receipt.receiptNo}).`
            : '';
        const msg = `Congratulations! ${student.name} has been admitted to ${schoolName}. Class: ${classLabel}, Student ID: ${student.studentCode}, Roll: ${student.rollNo}.${paidPart} (Date: ${dateStr}, Time: ${timeStr}).`;

        emitAppToast(`Sending admission SMS to ${student.name} (${phone})...`, 'info');
        await sendSMS(phone, msg, {
          type: 'admission',
          recipientName: student.name,
          authToken: authSession?.token,
        });
      })();
    },
    [smsStatus, authSession?.token, classMap, state.settings.collegeName]
  );

  const handleCollectMultiplePaymentsWithSms = useCallback(
    (params: Parameters<typeof collectMultiplePayments>[0]) => {
      const previousDue = getStudentFinancials(params.studentId).totalDue;
      const receipt = collectMultiplePayments(params);
      if (receipt && receipt.amountPaid > 0) {
        const waivedNow = (receipt.lineItems ?? []).reduce(
          (sum, li) => sum + (li.waiverAppliedNow || 0),
          0
        );
        const lateFineNow = (receipt.lineItems ?? []).reduce(
          (sum, li) => sum + (li.lateFineAdded || 0),
          0
        );
        const remainingDueAfter = Math.max(
          0,
          previousDue + lateFineNow - waivedNow - receipt.amountPaid
        );
        maybeSendAutoFeePaidSms(params.studentId, receipt, remainingDueAfter);
      }
      return receipt;
    },
    [collectMultiplePayments, getStudentFinancials, maybeSendAutoFeePaidSms]
  );

  const handleCreateFeeAndPayWithSms = useCallback(
    (params: Parameters<typeof createFeeInvoiceAndOptionalPay>[0]) => {
      const previousDue = getStudentFinancials(params.studentId).totalDue;
      const result = createFeeInvoiceAndOptionalPay(params);
      if (result.receipt && result.receipt.amountPaid > 0) {
        const newInvoiceDue = Math.max(
          0,
          result.invoice.totalAmount - result.invoice.discount - result.invoice.paidAmount
        );
        const remainingDueAfter = Math.max(0, previousDue + newInvoiceDue);
        maybeSendAutoFeePaidSms(params.studentId, result.receipt, remainingDueAfter);
      }
      return result;
    },
    [createFeeInvoiceAndOptionalPay, getStudentFinancials, maybeSendAutoFeePaidSms]
  );

  const maybeSendAutoAttendanceSms = useCallback(
    (
      date: string,
      studentId: string,
      nextStatus: AttendanceStatus,
      silent = false,
      autoLateCutoffLabel?: string
    ) => {
      if (nextStatus !== 'late' && nextStatus !== 'absent') return;
      if (nextStatus === 'late' && !smsStatus.autoLateSmsEnabled) return;
      if (nextStatus === 'absent' && !smsStatus.autoAbsentSmsEnabled) return;

      const alreadySameStatus = state.attendance.some(
        (rec) => rec.date === date && rec.entries?.[studentId] === nextStatus
      );
      if (alreadySameStatus) return;

      const stu = studentMap.get(studentId);
      if (!stu) return;
      const phone = getStudentPreferredPhone(stu);
      const label = nextStatus === 'late' ? 'Late' : 'Absent';
      if (!phone) {
        if (!silent) {
          emitAppToast(
            autoLateCutoffLabel
              ? `Marked Late (after ${autoLateCutoffLabel}). SMS skipped: no phone saved for ${stu.name}.`
              : `${label} SMS skipped: no guardian or student phone saved for ${stu.name}.`,
            'info'
          );
        }
        return;
      }

      void (async () => {
        let activeStatus = smsStatus;
        if (!activeStatus.configured) {
          const fresh = await fetchSmsStatus(authSession?.token);
          if (fresh) {
            activeStatus = fresh;
            smsStatusSeqRef.current += 1;
            setSmsStatus(fresh);
          }
        }
        if (nextStatus === 'late' && !activeStatus.autoLateSmsEnabled) return;
        if (nextStatus === 'absent' && !activeStatus.autoAbsentSmsEnabled) return;
        if (!activeStatus.configured) {
          if (!silent) {
            emitAppToast(
              autoLateCutoffLabel
                ? `Marked Late (after ${autoLateCutoffLabel}). SMS not sent: configure API Key & Secret.`
                : `${label} SMS not sent: configure your SMS API Key & Secret in SMS Settings.`,
              'error'
            );
          }
          return;
        }

        const nowTime = formatCurrentTime12h();
        if (!silent) {
          emitAppToast(
            autoLateCutoffLabel
              ? `Auto-marked Late (${nowTime}, after ${autoLateCutoffLabel}) — sending SMS to ${stu.name}...`
              : `Sending ${label} SMS to ${stu.name} (${phone})...`,
            'info'
          );
        }
        const msg =
          nextStatus === 'late'
            ? formatLateSmsMessage(
                activeStatus.lateTemplate,
                stu,
                date,
                state.settings.collegeName,
                nowTime
              )
            : formatAbsentSmsMessage(
                activeStatus.absentTemplate,
                stu,
                date,
                state.settings.collegeName,
                nowTime
              );

        await sendSMS(phone, msg, {
          type: nextStatus,
          recipientName: stu.name,
          authToken: authSession?.token,
          silent,
        });
      })();
    },
    [smsStatus, state.attendance, studentMap, authSession?.token, state.settings.collegeName]
  );

  const handleMarkAttendanceWithSms = useCallback(
    (
      date: string,
      classId: string,
      section: string,
      studentId: string,
      status: AttendanceStatus
    ) => {
      const upgradedToLate =
        status === 'present' && isAfterCutoffTime(smsStatus.lateEntryCutoffTime, date);
      const effectiveStatus: AttendanceStatus = upgradedToLate ? 'late' : status;
      const cutoffLabel = upgradedToLate
        ? formatCutoffTime12h(smsStatus.lateEntryCutoffTime)
        : undefined;
      if (upgradedToLate && !smsStatus.autoLateSmsEnabled) {
        emitAppToast(
          `Marked Late automatically (${formatCurrentTime12h()} is after ${cutoffLabel}).`,
          'info'
        );
      }
      markAttendance(date, classId, section, studentId, effectiveStatus);
      maybeSendAutoAttendanceSms(date, studentId, effectiveStatus, false, cutoffLabel);
    },
    [
      markAttendance,
      maybeSendAutoAttendanceSms,
      smsStatus.lateEntryCutoffTime,
      smsStatus.autoLateSmsEnabled,
    ]
  );

  const handleMarkBulkAttendanceWithSms = useCallback(
    (
      date: string,
      classId: string,
      section: string,
      studentIds: string[],
      status: AttendanceStatus
    ) => {
      const enabled =
        smsStatus.configured &&
        ((status === 'absent' && smsStatus.autoAbsentSmsEnabled) ||
          (status === 'late' && smsStatus.autoLateSmsEnabled));

      const toNotify = enabled
        ? studentIds.filter((studentId) => {
            const alreadySame = state.attendance.some(
              (rec) => rec.date === date && rec.entries?.[studentId] === status
            );
            if (alreadySame) return false;
            const stu = studentMap.get(studentId);
            return Boolean(stu && getStudentPreferredPhone(stu));
          })
        : [];

      markBulkAttendance(date, classId, section, studentIds, status);

      if (toNotify.length === 0 || (status !== 'absent' && status !== 'late')) return;

      if (toNotify.length === 1) {
        maybeSendAutoAttendanceSms(date, toNotify[0], status, false);
        return;
      }

      void (async () => {
        let sent = 0;
        let failed = 0;
        for (const studentId of toNotify) {
          const stu = studentMap.get(studentId);
          const phone = stu ? getStudentPreferredPhone(stu) : '';
          if (!stu || !phone) continue;
          const nowTime = formatCurrentTime12h();
          const msg =
            status === 'late'
              ? formatLateSmsMessage(
                  smsStatus.lateTemplate,
                  stu,
                  date,
                  state.settings.collegeName,
                  nowTime
                )
              : formatAbsentSmsMessage(
                  smsStatus.absentTemplate,
                  stu,
                  date,
                  state.settings.collegeName,
                  nowTime
                );
          const res = await sendSMS(phone, msg, {
            type: status,
            recipientName: stu.name,
            authToken: authSession?.token,
            silent: true,
          });
          if (res.ok) sent += 1;
          else failed += 1;
        }
        const label = status === 'absent' ? 'Absent' : 'Late';
        if (sent > 0) {
          emitAppToast(
            failed > 0
              ? `Auto ${label} SMS: ${sent} sent, ${failed} failed.`
              : `Auto ${label} SMS sent to ${sent} guardian(s).`,
            failed > 0 ? 'info' : 'success'
          );
        } else if (failed > 0) {
          emitAppToast(`Auto ${label} SMS failed for ${failed} student(s).`, 'error');
        }
      })();
    },
    [
      markBulkAttendance,
      maybeSendAutoAttendanceSms,
      smsStatus,
      state.attendance,
      studentMap,
      authSession?.token,
      state.settings.collegeName,
    ]
  );

  const handleMarkFaceAttendanceWithSms = useCallback(
    async (
      date: string,
      classId: string,
      section: string,
      studentId: string,
      status: AttendanceStatus
    ) => {
      const upgradedToLate =
        status === 'present' && isAfterCutoffTime(smsStatus.lateEntryCutoffTime, date);
      const effectiveStatus: AttendanceStatus = upgradedToLate ? 'late' : status;
      const cutoffLabel = upgradedToLate
        ? formatCutoffTime12h(smsStatus.lateEntryCutoffTime)
        : undefined;
      const alreadySameStatus = state.attendance.some(
        (rec) => rec.date === date && rec.entries?.[studentId] === effectiveStatus
      );
      const res = await markFaceAttendanceFast(
        date,
        classId,
        section,
        studentId,
        effectiveStatus
      );
      if (res.ok && upgradedToLate && !smsStatus.autoLateSmsEnabled) {
        emitAppToast(
          `Marked Late automatically (${formatCurrentTime12h()} is after ${cutoffLabel}).`,
          'info'
        );
      }
      const shouldTrySms =
        res.ok &&
        !alreadySameStatus &&
        ((effectiveStatus === 'late' && smsStatus.autoLateSmsEnabled) ||
          (effectiveStatus === 'absent' && smsStatus.autoAbsentSmsEnabled));
      if (shouldTrySms && (effectiveStatus === 'late' || effectiveStatus === 'absent')) {
        const stu = studentMap.get(studentId);
        const phone = stu ? getStudentPreferredPhone(stu) : '';
        const label = effectiveStatus === 'late' ? 'Late' : 'Absent';
        if (stu && !phone) {
          emitAppToast(
            cutoffLabel
              ? `Marked Late (after ${cutoffLabel}). SMS skipped: no phone saved for ${stu.name}.`
              : `${label} SMS skipped: no guardian or student phone saved for ${stu.name}.`,
            'info'
          );
        } else if (stu && phone) {
          void (async () => {
            let activeStatus = smsStatus;
            if (!activeStatus.configured) {
              const fresh = await fetchSmsStatus(authSession?.token);
              if (fresh) {
                activeStatus = fresh;
                smsStatusSeqRef.current += 1;
                setSmsStatus(fresh);
              }
            }
            if (effectiveStatus === 'late' && !activeStatus.autoLateSmsEnabled) return;
            if (effectiveStatus === 'absent' && !activeStatus.autoAbsentSmsEnabled) return;
            if (!activeStatus.configured) {
              emitAppToast(
                cutoffLabel
                  ? `Marked Late (after ${cutoffLabel}). SMS not sent: configure API Key & Secret.`
                  : `${label} SMS not sent: configure your SMS API Key & Secret in SMS Settings.`,
                'error'
              );
              return;
            }
            const nowTime = formatCurrentTime12h();
            emitAppToast(
              cutoffLabel
                ? `Auto-marked Late (${nowTime}, after ${cutoffLabel}) — sending SMS to ${stu.name}...`
                : `Sending ${label} SMS to ${stu.name} (${phone})...`,
              'info'
            );
            const msg =
              effectiveStatus === 'late'
                ? formatLateSmsMessage(
                    activeStatus.lateTemplate,
                    stu,
                    date,
                    state.settings.collegeName,
                    nowTime
                  )
                : formatAbsentSmsMessage(
                    activeStatus.absentTemplate,
                    stu,
                    date,
                    state.settings.collegeName,
                    nowTime
                  );
            await sendSMS(phone, msg, {
              type: effectiveStatus,
              recipientName: stu.name,
              authToken: authSession?.token,
            });
          })();
        }
      }
      return { ...res, appliedStatus: effectiveStatus };
    },
    [
      state.attendance,
      markFaceAttendanceFast,
      smsStatus,
      studentMap,
      authSession?.token,
      state.settings.collegeName,
    ]
  );

  const visibleNavItems = useMemo(() => {
    if (!authSession) return [];
    if (authSession.user.role === 'teacher') {
      const allowed = new Set<NavTab>([
        'student-lookup',
        'register',
        'sheet',
        'face-attendance',
        'exams',
        'question-maker',
        'id-cards',
      ]);
      return NAV_ITEMS.filter((item) => allowed.has(item.id));
    }
    return NAV_ITEMS;
  }, [authSession]);

  // Background idle pre-warming of core section JS chunks after login & hydration
  useEffect(() => {
    if (!authSession || authSession.user.role === 'student' || hydratingFromServer) return;
    const warmQueue: NavTab[] =
      authSession.user.role === 'admin'
        ? [
            'overview',
            'admissions',
            'student-lookup',
            'register',
            'sheet',
            'fees',
            'dues',
            'sms-center',
            'website-control',
            'new-admission',
            'setup',
          ]
        : ['register', 'student-lookup', 'sheet', 'exams', 'question-maker'];

    let cancelled = false;
    let index = 0;
    let timerId: number | null = null;

    const stepWarm = () => {
      if (cancelled || index >= warmQueue.length) return;
      prefetchTabChunk(warmQueue[index]);
      index += 1;
      if (index < warmQueue.length) {
        timerId = window.setTimeout(stepWarm, 260);
      }
    };

    timerId = window.setTimeout(stepWarm, 350);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [authSession, hydratingFromServer]);

  // Sync student & teacher directory to server only when auth-relevant fields change (debounced)
  useEffect(() => {
    if (authSession?.user.role !== 'admin' || hydratingFromServer) return;

    const studentEntries = state.students.map((s) => ({
      id: s.id,
      studentCode: s.studentCode,
      rollNo: s.rollNo,
      name: s.name,
      phone: s.phone,
      guardianPhone: s.guardianPhone,
      status: s.status,
    }));
    const teacherEntries = state.teachers.map((t) => ({
      id: t.id,
      teacherCode: t.teacherCode,
      name: t.name,
      department: t.department,
      designation: t.designation,
      status: t.status,
    }));

    const signature = `${authSession.token}:${JSON.stringify(studentEntries)}:${JSON.stringify(teacherEntries)}`;
    if (signature === lastDirSyncSignatureRef.current) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastDirSyncSignatureRef.current = signature;
      fetch('/api/auth/directory/sync', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          students: studentEntries,
          teachers: teacherEntries,
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { teacherPasswordStatus?: Record<string, string> } | null) => {
          if (cancelled || !data?.teacherPasswordStatus) return;
          const statusMap = data.teacherPasswordStatus;
          state.teachers.forEach((t) => {
            const codeKey = t.teacherCode.trim().toUpperCase();
            const serverUpdatedAt = statusMap[codeKey];
            const shouldHavePass = Boolean(serverUpdatedAt);
            if (
              Boolean(t.hasPassword) !== shouldHavePass ||
              (serverUpdatedAt && t.passwordUpdatedAt !== serverUpdatedAt)
            ) {
              saveTeacher({
                ...t,
                hasPassword: shouldHavePass,
                passwordUpdatedAt: serverUpdatedAt,
              });
            }
          });
        })
        .catch(() => {
          // Non-blocking background sync
        });
    }, 1000);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [authSession, hydratingFromServer, state.students, state.teachers, saveTeacher]);

  const handleSetTeacherPassword = useCallback(
    async (teacher: Teacher, password: string) => {
      if (!authSession || authSession.user.role !== 'admin') {
        throw new Error('Admin authentication is required to set teacher passwords.');
      }
      const res = await fetch('/api/auth/teacher/set-password', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authSession.token}`,
        },
        body: JSON.stringify({
          id: teacher.id,
          teacherCode: teacher.teacherCode,
          name: teacher.name,
          department: teacher.department,
          designation: teacher.designation,
          password,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update teacher password.');
      }
      saveTeacher({
        ...teacher,
        hasPassword: true,
        passwordUpdatedAt: data.updatedAt,
      });
    },
    [authSession, saveTeacher]
  );

  const handleDeleteTeacherWithAuth = useCallback(
    (teacherId: string) => {
      const target = state.teachers.find((t) => t.id === teacherId);
      deleteTeacher(teacherId);
      if (target && authSession?.user.role === 'admin') {
        void fetch('/api/auth/teacher/remove-password', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authSession.token}`,
          },
          body: JSON.stringify({ teacherCode: target.teacherCode }),
        }).catch(() => {
          // Ignore cleanup error
        });
      }
    },
    [state.teachers, deleteTeacher, authSession]
  );

  const handleLogout = useCallback(async () => {
    await flushServerSync();
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).catch(() => undefined);
    setAuthSession(null);
    setVisitedTabs(new Set(['overview']));
    setPublicView('website');
    loadPublicBranding();
    setActiveReceipt(null);
    setProfileStudentId(null);
    setEditingStudent(null);
    setReturnTab(null);
    setPromoteModalOpen(false);
    setMobileMenuOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      try {
        window.history.replaceState(null, '', '/');
      } catch {
        // Ignore history restrictions
      }
    }
  }, [flushServerSync, loadPublicBranding]);

  // Navigate to separate page URL & cache last visited section using non-blocking startTransition
  const navigateToTab = useCallback((tab: NavTab) => {
    prefetchTabChunk(tab);
    startTransition(() => {
      setActiveTab(tab);
      setVisitedTabs((prev) => {
        if (prev.has(tab)) return prev;
        const next = new Set(prev);
        next.add(tab);
        return next;
      });
    });
    setCachedViewState('active_tab', tab);
    const navMeta = NAV_ITEMS.find((n) => n.id === tab);
    if (navMeta && typeof window !== 'undefined') {
      const targetPath = navMeta.path;
      if (window.location.pathname !== targetPath) {
        try {
          window.history.pushState({ tab }, '', targetPath);
        } catch {
          // Ignore pushState restrictions
        }
      }
      document.title = `Holy Child International School — ${navMeta.label}`;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    if (authSession?.user.role !== 'teacher') return;
    const allowed = new Set<NavTab>([
      'student-lookup',
      'register',
      'sheet',
      'face-attendance',
      'exams',
      'question-maker',
      'id-cards',
    ]);
    if (!allowed.has(activeTab)) {
      navigateToTab('register');
    }
  }, [authSession, activeTab, navigateToTab]);

  // Keep browser tab title synced with Holy Child International School and support browser history navigation
  useEffect(() => {
    if (!authSession) {
      document.title = 'Holy Child International School';
    } else if (authSession.user.role === 'student') {
      document.title = 'Holy Child International School — Student Portal';
    } else {
      const navMeta = NAV_ITEMS.find((n) => n.id === activeTab);
      document.title = navMeta
        ? `Holy Child International School — ${navMeta.label}`
        : 'Holy Child International School';
    }
    const handlePopState = () => {
      const resolved = resolveTabFromUrl();
      setActiveTab(resolved);
      setCachedViewState('active_tab', resolved);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeTab, authSession]);

  // Global async/unhandled error guard
  useEffect(() => {
    const isIgnoredRuntimeNoise = (msg: string) =>
      /ResizeObserver|WebSocket closed without opened|failed to connect to websocket|vite.*websocket/i.test(
        msg
      );

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason =
        event.reason instanceof Error
          ? event.reason.message
          : typeof event.reason === 'string'
          ? event.reason
          : 'An unexpected background operation failed.';
      if (isIgnoredRuntimeNoise(reason)) {
        event.preventDefault();
        return;
      }
      setRuntimeError(reason);
    };
    const handleWindowError = (event: ErrorEvent) => {
      if (event.message && !isIgnoredRuntimeNoise(event.message)) {
        setRuntimeError(event.message);
      }
    };
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    window.addEventListener('error', handleWindowError);
    return () => {
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
      window.removeEventListener('error', handleWindowError);
    };
  }, []);

  const totalPendingDue = useMemo(
    () => state.invoices.reduce((sum, inv) => sum + getInvoiceDueAmount(inv), 0),
    [state.invoices]
  );

  const dueStudentCount = useMemo(
    () =>
      state.students.filter(
        (s) => s.status === 'active' && getStudentFinancials(s.id).totalDue > 0
      ).length,
    [state.students, getStudentFinancials]
  );

  const handleOpenNewAdmission = () => {
    if (activeTab !== 'new-admission') {
      setReturnTab(activeTab);
    }
    setEditingStudent(null);
    navigateToTab('new-admission');
  };

  const handleOpenPromote = (fromClassId?: string) => {
    setPromoteFromClassId(fromClassId);
    setPromoteModalOpen(true);
  };

  const handleEditStudent = (stu: Student) => {
    if (activeTab !== 'new-admission') {
      setReturnTab(activeTab);
    }
    setEditingStudent(stu);
    navigateToTab('new-admission');
  };

  const handleOpenStudentLookup = (studentId: string | null) => {
    if (activeTab !== 'student-lookup') {
      setReturnTab(activeTab);
    }
    setProfileStudentId(studentId);
    navigateToTab('student-lookup');
  };

  const handleCollectFeeForStudent = (studentId: string) => {
    setFeeCollectorStudentId(studentId);
    navigateToTab('fees');
  };

  const handleSelectClassRegister = (classId: string) => {
    setSelectedRegisterClassId(classId);
    navigateToTab('register');
  };

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setSearchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const globalSearchMatches = useMemo(() => {
    const raw = globalSearch.trim().toLowerCase();
    if (!raw) return [];
    const digitsOnly = raw.replace(/\D/g, '');

    return state.students
      .filter((stu) => {
        if (stu.studentCode.toLowerCase().includes(raw)) return true;
        if (stu.name.toLowerCase().includes(raw)) return true;
        if (String(stu.rollNo).includes(raw)) return true;
        if (stu.phone.toLowerCase().includes(raw)) return true;
        if (stu.guardianPhone.toLowerCase().includes(raw)) return true;
        if (digitsOnly.length >= 3) {
          const stuDigits = stu.phone.replace(/\D/g, '');
          const guardDigits = stu.guardianPhone.replace(/\D/g, '');
          if (stuDigits.includes(digitsOnly) || guardDigits.includes(digitsOnly)) {
            return true;
          }
        }
        return false;
      })
      .sort((a, b) => {
        const aExact = a.studentCode.toLowerCase() === raw ? 0 : 1;
        const bExact = b.studentCode.toLowerCase() === raw ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return a.rollNo - b.rollNo;
      })
      .slice(0, 8);
  }, [globalSearch, state.students]);

  const handleOpenSearchedStudent = (stu: Student) => {
    setSearchDropdownOpen(false);
    handleOpenStudentLookup(stu.id);
  };

  const handleGlobalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (globalSearchMatches.length > 0) {
      handleOpenSearchedStudent(globalSearchMatches[0]);
    } else if (globalSearch.trim()) {
      setSearchDropdownOpen(false);
      handleOpenStudentLookup(null);
    }
  };

  const receiptStudent = activeReceipt ? studentMap.get(activeReceipt.studentId) : undefined;
  const receiptClass = receiptStudent ? classMap.get(receiptStudent.classId) : undefined;
  const receiptInvoice = activeReceipt
    ? state.invoices.find((inv) => inv.id === activeReceipt.invoiceId)
    : undefined;
  const receiptRemainingDue = receiptStudent
    ? getStudentFinancials(receiptStudent.id).totalDue
    : 0;

  const activeNavMeta =
    visibleNavItems.find((n) => n.id === activeTab) ?? visibleNavItems[0] ?? NAV_ITEMS[0];

  const handleLoginSuccess = (session: AuthSession) => {
    setAuthSession(session);
    if (session.user.role === 'teacher') {
      navigateToTab('register');
    } else if (session.user.role === 'admin') {
      navigateToTab('overview');
    }
  };

  const publicSettings = useMemo<CollegeSettings>(() => {
    if (!publicBranding) return state.settings;
    return {
      ...state.settings,
      collegeName: publicBranding.collegeName ?? state.settings.collegeName,
      collegeSubtitle: publicBranding.collegeSubtitle ?? state.settings.collegeSubtitle,
      eiinCode: publicBranding.eiinCode ?? state.settings.eiinCode,
      academicSession: publicBranding.academicSession ?? state.settings.academicSession,
      address: publicBranding.address ?? state.settings.address,
      phone: publicBranding.phone ?? state.settings.phone,
      email: publicBranding.email ?? state.settings.email,
      website: publicBranding.website ?? state.settings.website,
      logoUrl: publicBranding.logoUrl ?? state.settings.logoUrl,
      principalName: publicBranding.principalName ?? state.settings.principalName,
      notices: publicBranding.notices ?? state.settings.notices,
      websiteConfig: publicBranding.websiteConfig ?? state.settings.websiteConfig,
    };
  }, [state.settings, publicBranding]);

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
        <div className="w-full">
          <SectionPageSkeleton label="Session" />
        </div>
      </div>
    );
  }

  // Gate 1: Show public institutional website first, then login screen when selected
  if (!authSession) {
    const showWebsiteFirst = publicSettings.websiteConfig?.enabled !== false;
    if (showWebsiteFirst && publicView === 'website') {
      return (
        <Suspense fallback={<SectionPageSkeleton label="Institution Website" />}>
          <PublicWebsiteView
            settings={publicSettings}
            publicNotices={publicSettings.notices}
            publicData={publicBranding?.publicData ?? null}
            onSelectLogin={(role, context) => {
              setSelectedLoginRole(role);
              setLoginContext(context);
              setPublicView('login');
              if (typeof window !== 'undefined') {
                window.scrollTo({ top: 0, behavior: 'auto' });
              }
            }}
          />
        </Suspense>
      );
    }

    return (
      <LoginView
        settings={publicSettings}
        initialRole={selectedLoginRole}
        loginContext={loginContext}
        onBackToWebsite={showWebsiteFirst ? () => setPublicView('website') : undefined}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  // Gate 2: Dedicated Student Portal for Student Role
  if (authSession.user.role === 'student') {
    if (hydratingFromServer) {
      return (
        <div className="min-h-screen bg-slate-50 p-4 sm:p-6 lg:p-8">
          <div className="w-full">
            <SectionPageSkeleton label="Student Portal" />
          </div>
        </div>
      );
    }

    const loggedStudent =
      studentMap.get(authSession.user.id) ??
      state.students.find(
        (s) => s.studentCode.trim().toUpperCase() === authSession.user.code.trim().toUpperCase()
      );

    if (!loggedStudent) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <AlertCircle className="mx-auto h-9 w-9 text-amber-500" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              Student Record Not Loaded
            </h2>
            <p className="mt-1.5 text-xs text-slate-500">
              Your session ({authSession.user.code}) is verified, but your student profile could not be fetched from the server. Please retry or sign out and try again.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={reloadFromServer}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                <LogOut className="h-3.5 w-3.5" />
                Back to Login
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <>
        <SectionErrorBoundary sectionName="Student Portal" onGoHome={handleLogout}>
          <Suspense fallback={<SectionPageSkeleton label="Student Portal" />}>
            <StudentPortalView
              student={loggedStudent}
              collegeClass={classMap.get(loggedStudent.classId)}
              classes={state.classes}
              classMap={classMap}
              settings={state.settings}
              financials={getStudentFinancials(loggedStudent.id)}
              attendanceStats={getStudentAttendanceStats(loggedStudent.id)}
              transactions={state.transactions}
              exams={state.exams}
              attendance={state.attendance}
              onViewReceipt={setActiveReceipt}
              onLogout={handleLogout}
            />
          </Suspense>
        </SectionErrorBoundary>

        {activeReceipt && (
          <SectionErrorBoundary sectionName="Money Receipt">
            <Suspense fallback={null}>
              <ReceiptModal
                receipt={activeReceipt}
                student={loggedStudent}
                collegeClass={classMap.get(loggedStudent.classId)}
                invoice={state.invoices.find(
                  (inv) => inv.id === activeReceipt.invoiceId
                )}
                settings={state.settings}
                remainingDue={getStudentFinancials(loggedStudent.id).totalDue}
                onClose={() => setActiveReceipt(null)}
              />
            </Suspense>
          </SectionErrorBoundary>
        )}
      </>
    );
  }

  const isAdmin = authSession.user.role === 'admin';
  const loggedTeacher =
    authSession.user.role === 'teacher'
      ? state.teachers.find(
          (t) =>
            t.id === authSession.user.id ||
            t.teacherCode.toUpperCase() === authSession.user.code.toUpperCase()
        )
      : undefined;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-100/70 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="no-print fixed inset-0 z-40 bg-slate-900/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-slate-800/80 bg-gradient-to-b from-slate-900 via-slate-900 to-indigo-950 text-slate-200 shadow-xl transition-transform duration-200 lg:w-64 lg:translate-x-0 lg:shadow-none ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Sidebar Navigation"
      >
        {/* Brand Lockup */}
        <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            {state.settings.logoUrl ? (
              <img
                src={state.settings.logoUrl}
                alt={state.settings.collegeName}
                className="h-8 w-8 shrink-0 rounded-lg border border-white/20 bg-white object-contain p-0.5"
              />
            ) : (
              <svg
                viewBox="0 0 36 36"
                className="h-8 w-8 shrink-0"
                aria-hidden="true"
              >
                <rect width="36" height="36" rx="10" fill="#4F46E5" />
                <path
                  d="M18 8L28 13L18 18L8 13L18 8Z"
                  fill="#FFFFFF"
                />
                <path
                  d="M11.5 16.5V22.5C11.5 24.4 14.4 26 18 26C21.6 26 24.5 24.4 24.5 22.5V16.5L18 19.8L11.5 16.5Z"
                  fill="#C7D2FE"
                />
              </svg>
            )}
            <div className="min-w-0">
              <p className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
                CampusLedger
              </p>
              <p className="truncate text-[11px] text-indigo-200/75">
                {state.settings.collegeName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Main Navigation">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => prefetchTabChunk(item.id)}
                onFocus={() => prefetchTabChunk(item.id)}
                onClick={() => {
                  navigateToTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2 text-sm font-semibold transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-500 via-indigo-600 to-sky-500 text-white shadow-md shadow-indigo-950/50'
                    : 'text-slate-300 hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                      isActive ? 'bg-white/20 text-white' : item.accentClass
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  {item.label}
                </span>

                {isAdmin && item.id === 'dues' && dueStudentCount > 0 && (
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${
                      isActive ? 'text-rose-100' : 'text-rose-400'
                    }`}
                  >
                    {dueStudentCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Bottom User / Financial Summary */}
        <div className="border-t border-white/10 p-4 space-y-3">
          {isAdmin ? (
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <div className="flex items-center justify-between text-xs text-indigo-200/80">
                <span>Active Students</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {state.students.filter((s) => s.status === 'active').length}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs">
                <span className="text-indigo-200/80">Pending Dues</span>
                <span className="font-mono font-bold text-rose-300 tabular-nums">
                  {formatMoney(totalPendingDue, state.settings.currencySymbol)}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
              <p className="text-[11px] font-semibold text-cyan-300 uppercase">
                Faculty Session
              </p>
              <p className="mt-1 truncate text-xs font-bold text-white">
                {authSession.user.name}
              </p>
              <p className="font-mono text-[11px] text-indigo-200/80">
                {authSession.user.code}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5 text-slate-300" />
            Sign Out ({isAdmin ? 'Admin' : 'Teacher'})
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div
        className={`flex min-h-screen min-w-0 flex-col lg:pl-64 print:pl-0 ${
          activeReceipt ? 'no-print' : ''
        }`}
      >
        {/* Top Header */}
        <header className="no-print sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-2 px-3.5 sm:gap-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Open sidebar menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="hidden font-medium text-slate-400 sm:inline whitespace-nowrap">
                  {state.settings.collegeName}
                </span>
                <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
                  /
                </span>
                <span className="truncate font-semibold text-slate-900">
                  {activeNavMeta.label}
                </span>
              </div>
            </div>

            <div
              ref={searchContainerRef}
              className="relative flex items-center gap-1.5 sm:gap-2.5 shrink-0"
            >
              {/* Mobile Search Toggle */}
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen((prev) => !prev);
                  setSearchDropdownOpen(true);
                }}
                className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border transition-colors md:hidden ${
                  mobileSearchOpen
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
                aria-label="Toggle student search"
              >
                <Search className="h-4 w-4" />
              </button>

              {/* Desktop Inline Search */}
              <form onSubmit={handleGlobalSearchSubmit} className="relative hidden md:block">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={globalSearch}
                  onFocus={() => setSearchDropdownOpen(true)}
                  onChange={(e) => {
                    setGlobalSearch(e.target.value);
                    setSearchDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchDropdownOpen(false);
                    }
                  }}
                  placeholder="Search ID, phone, roll or name..."
                  aria-label="Search student by ID, phone, roll or name"
                  className="w-56 lg:w-72 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-8 pl-9 text-sm text-slate-900 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalSearch('');
                      setSearchDropdownOpen(false);
                    }}
                    className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </form>

              <span className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 xl:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                {isAdmin ? 'Admin' : `${authSession.user.name} (${authSession.user.code})`}
              </span>

              {isAdmin && (
                <button
                  type="button"
                  onClick={handleOpenNewAdmission}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 sm:px-3.5 sm:text-sm whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-4 w-4" />
                  <span className="sm:hidden">Admit</span>
                  <span className="hidden sm:inline">New Admission</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:min-w-0 sm:px-3 whitespace-nowrap shrink-0"
                title="Sign Out"
                aria-label="Sign Out"
              >
                <LogOut className="h-4 w-4 text-slate-500" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>

              {searchDropdownOpen && globalSearch.trim().length > 0 && (
                <div className="fixed left-3 right-3 top-[122px] z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl md:absolute md:left-auto md:right-0 md:top-full md:mt-2 md:w-96">
                  <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-[11px] font-semibold text-slate-500 uppercase">
                    Student Quick Lookup ({globalSearchMatches.length})
                  </div>

                  {globalSearchMatches.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      No student found matching &ldquo;{globalSearch.trim()}&rdquo;
                    </div>
                  ) : (
                    <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {globalSearchMatches.map((stu) => {
                        const cls = classMap.get(stu.classId);
                        const fin = getStudentFinancials(stu.id);
                        return (
                          <button
                            key={stu.id}
                            type="button"
                            onClick={() => {
                              setMobileSearchOpen(false);
                              handleOpenSearchedStudent(stu);
                            }}
                            className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-indigo-50/60"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-xs font-bold text-slate-900">
                                  {stu.name}
                                </span>
                                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                                  {stu.studentCode}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                {cls?.code ?? cls?.name ?? '—'} · Sec {stu.section} · Roll{' '}
                                {stu.rollNo} ·{' '}
                                <span className="font-mono text-slate-700">{stu.phone}</span>
                              </p>
                            </div>
                            <div className="shrink-0 text-right">
                              {fin.totalDue > 0 ? (
                                <span className="block font-mono text-[11px] font-bold text-rose-600">
                                  Due {formatMoney(fin.totalDue, state.settings.currencySymbol)}
                                </span>
                              ) : (
                                <span className="block text-[11px] font-semibold text-emerald-600">
                                  Cleared
                                </span>
                              )}
                              <span className="text-[10px] font-semibold text-indigo-600">
                                Info &amp; Result →
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {globalSearchMatches.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchDropdownOpen(false);
                        setMobileSearchOpen(false);
                        handleOpenStudentLookup(null);
                      }}
                      className="w-full border-t border-slate-100 bg-slate-50 px-3.5 py-2 text-center text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
                    >
                      Open Full-Screen Student Lookup Page
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Expandable Mobile Search Bar */}
          {mobileSearchOpen && (
            <div className="border-t border-slate-100 bg-slate-50/90 px-3.5 py-2.5 md:hidden">
              <form onSubmit={handleGlobalSearchSubmit} className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={globalSearch}
                  autoFocus
                  onFocus={() => setSearchDropdownOpen(true)}
                  onChange={(e) => {
                    setGlobalSearch(e.target.value);
                    setSearchDropdownOpen(true);
                  }}
                  placeholder="Search ID, phone, roll or name..."
                  aria-label="Mobile student search"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-9 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalSearch('');
                      setSearchDropdownOpen(false);
                    }}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                    aria-label="Clear mobile search"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </form>
            </div>
          )}
        </header>

        {/* Active View Content — Each Section Loads Lazily as Its Own Page */}
        <main className="w-full min-w-0 flex-1 p-3.5 sm:p-6 lg:p-8 print:max-w-none print:p-0">
          {(storageError || runtimeError) && (
            <div className="no-print mb-5 flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="truncate">{storageError || runtimeError}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  dismissStorageError();
                  setRuntimeError(null);
                }}
                className="rounded-md px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {globalToast && (
            <div
              className={`no-print mb-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-xs ${
                globalToastTone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : globalToastTone === 'info'
                  ? 'border-sky-200 bg-sky-50 text-sky-800'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
              role="status"
            >
              <span>{globalToast}</span>
              <button
                type="button"
                onClick={() => setGlobalToast('')}
                className="rounded p-1 opacity-70 hover:opacity-100"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {!isAdmin && (
            <ScrollingNoticeTicker
              notices={state.settings.notices}
              audience="teacher"
              className="mb-5"
            />
          )}

          <SectionErrorBoundary
            key={activeTab}
            sectionName={activeNavMeta.label}
            onGoHome={() => navigateToTab(isAdmin ? 'overview' : 'register')}
          >
            <Suspense fallback={<SectionPageSkeleton label={activeNavMeta.label} />}>
              {isAdmin && (activeTab === 'overview' || visitedTabs.has('overview')) && (
                <div className={activeTab === 'overview' ? 'block' : 'hidden'}>
                  <OverviewView
                    state={state}
                    classMap={classMap}
                    studentMap={studentMap}
                    getStudentFinancials={getStudentFinancials}
                    onNavigate={navigateToTab}
                    onOpenAdmission={handleOpenNewAdmission}
                    onCollectFeeForStudent={handleCollectFeeForStudent}
                    onViewReceipt={setActiveReceipt}
                    onViewStudent={(stu) => handleOpenStudentLookup(stu.id)}
                    onSelectClassRegister={handleSelectClassRegister}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'admissions' || visitedTabs.has('admissions')) && (
                <div className={activeTab === 'admissions' ? 'block' : 'hidden'}>
                  <AdmissionsView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    settings={state.settings}
                    globalSearch={globalSearch}
                    authToken={authSession?.token}
                    onUpdateSettings={updateSettings}
                    getStudentFinancials={getStudentFinancials}
                    getStudentAttendanceStats={getStudentAttendanceStats}
                    onNewAdmission={handleOpenNewAdmission}
                    onOpenBulkAdmission={() => setBulkAdmissionModalOpen(true)}
                    onOpenPromote={handleOpenPromote}
                    onEditStudent={handleEditStudent}
                    onViewStudent={(stu) => handleOpenStudentLookup(stu.id)}
                    onCollectFee={handleCollectFeeForStudent}
                  />
                </div>
              )}

              {isAdmin && activeTab === 'new-admission' && (
                <AdmissionPageView
                  classes={state.classes}
                  existingStudents={state.students}
                  currencySymbol={state.settings.currencySymbol}
                  defaultSession={state.settings.academicSession}
                  editingStudent={editingStudent}
                  onOpenBulkAdmission={() => setBulkAdmissionModalOpen(true)}
                  onCancel={() => {
                    const dest =
                      returnTab && returnTab !== 'new-admission' ? returnTab : 'admissions';
                    setEditingStudent(null);
                    navigateToTab(dest);
                  }}
                  onAdmit={(payload) => {
                    const { student, receipt } = admitStudent(payload);
                    setEditingStudent(null);
                    setProfileStudentId(student.id);
                    const dest =
                      returnTab && returnTab !== 'new-admission' ? returnTab : 'admissions';
                    navigateToTab(dest);
                    setGlobalToast(
                      `Admitted ${student.name} (Student ID: ${student.studentCode}).`
                    );
                    setTimeout(() => setGlobalToast(''), 4000);
                    if (receipt) {
                      setActiveReceipt(receipt);
                    }
                    maybeSendAutoAdmissionWelcomeSms(student, receipt);
                  }}
                  onUpdate={(studentId, patch) => {
                    updateStudent(studentId, patch);
                    const dest =
                      returnTab && returnTab !== 'new-admission' ? returnTab : 'admissions';
                    setEditingStudent(null);
                    navigateToTab(dest);
                    setGlobalToast('Student profile updated.');
                    setTimeout(() => setGlobalToast(''), 3500);
                  }}
                />
              )}

              {(activeTab === 'student-lookup' || visitedTabs.has('student-lookup')) && (
                <div className={activeTab === 'student-lookup' ? 'block' : 'hidden'}>
                  <StudentLookupView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    settings={state.settings}
                    selectedStudentId={profileStudentId}
                    initialSearchQuery={globalSearch}
                    getStudentFinancials={getStudentFinancials}
                    getStudentAttendanceStats={getStudentAttendanceStats}
                    transactions={state.transactions}
                    exams={state.exams}
                    attendance={state.attendance}
                    readOnly={!isAdmin}
                    canGoBack={Boolean(returnTab && returnTab !== 'student-lookup')}
                    onBack={() => {
                      const dest =
                        returnTab && returnTab !== 'student-lookup'
                          ? returnTab
                          : isAdmin
                          ? 'admissions'
                          : 'register';
                      navigateToTab(dest);
                    }}
                    onSelectStudent={(id) => setProfileStudentId(id)}
                    onCollectFee={handleCollectFeeForStudent}
                    onEditStudent={handleEditStudent}
                    onViewReceipt={setActiveReceipt}
                    onMarkAttendance={handleMarkAttendanceWithSms}
                  />
                </div>
              )}

              {(activeTab === 'register' || visitedTabs.has('register')) && (
                <div className={activeTab === 'register' ? 'block' : 'hidden'}>
                  <ClassRegisterView
                    classes={state.classes}
                    students={state.students}
                    attendance={state.attendance}
                    settings={state.settings}
                    initialClassId={selectedRegisterClassId}
                    getStudentFinancials={getStudentFinancials}
                    getStudentAttendanceStats={getStudentAttendanceStats}
                    onMarkAttendance={handleMarkAttendanceWithSms}
                    onMarkBulkAttendance={handleMarkBulkAttendanceWithSms}
                    onViewStudent={(stu) => handleOpenStudentLookup(stu.id)}
                    onCollectFee={(stuId) => {
                      if (isAdmin) handleCollectFeeForStudent(stuId);
                    }}
                    autoLateSmsEnabled={smsStatus.autoLateSmsEnabled}
                    autoAbsentSmsEnabled={smsStatus.autoAbsentSmsEnabled}
                    lateEntryCutoffTime={smsStatus.lateEntryCutoffTime}
                    canToggleAutoLateSms={isAdmin}
                    onToggleAutoLateSms={() => void handleToggleAutoLateSms()}
                    onToggleAutoAbsentSms={() => void handleToggleAutoAbsentSms()}
                  />
                </div>
              )}

              {(activeTab === 'sheet' || visitedTabs.has('sheet')) && (
                <div className={activeTab === 'sheet' ? 'block' : 'hidden'}>
                  <AttendanceSheetView
                    classes={state.classes}
                    students={state.students}
                    attendance={state.attendance}
                    settings={state.settings}
                    onMarkAttendance={handleMarkAttendanceWithSms}
                    onViewStudent={(stu) => handleOpenStudentLookup(stu.id)}
                    autoLateSmsEnabled={smsStatus.autoLateSmsEnabled}
                    autoAbsentSmsEnabled={smsStatus.autoAbsentSmsEnabled}
                    lateEntryCutoffTime={smsStatus.lateEntryCutoffTime}
                    canToggleAutoLateSms={isAdmin}
                    onToggleAutoLateSms={() => void handleToggleAutoLateSms()}
                    onToggleAutoAbsentSms={() => void handleToggleAutoAbsentSms()}
                  />
                </div>
              )}

              {(activeTab === 'face-attendance' || visitedTabs.has('face-attendance')) && (
                <div className={activeTab === 'face-attendance' ? 'block' : 'hidden'}>
                  <FaceAttendanceView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    attendance={state.attendance}
                    settings={state.settings}
                    isAdmin={isAdmin}
                    isActive={activeTab === 'face-attendance'}
                    onEnrollStudentFace={enrollStudentFace}
                    onMarkFaceAttendanceFast={handleMarkFaceAttendanceWithSms}
                    onMarkBulkAttendance={handleMarkBulkAttendanceWithSms}
                    onViewStudent={(stu) => handleOpenStudentLookup(stu.id)}
                    autoLateSmsEnabled={smsStatus.autoLateSmsEnabled}
                    autoAbsentSmsEnabled={smsStatus.autoAbsentSmsEnabled}
                    lateEntryCutoffTime={smsStatus.lateEntryCutoffTime}
                    onToggleAutoLateSms={() => void handleToggleAutoLateSms()}
                    onToggleAutoAbsentSms={() => void handleToggleAutoAbsentSms()}
                  />
                </div>
              )}

              {(activeTab === 'exams' || visitedTabs.has('exams')) && (
                <div className={activeTab === 'exams' ? 'block' : 'hidden'}>
                  <ExamManagementView
                    exams={state.exams}
                    classes={state.classes}
                    classMap={classMap}
                    students={state.students}
                    studentMap={studentMap}
                    settings={state.settings}
                    teachers={state.teachers}
                    attendance={state.attendance}
                    currentTeacher={loggedTeacher}
                    isAdmin={isAdmin}
                    onSaveExam={saveExam}
                    onDeleteExam={deleteExam}
                  />
                </div>
              )}

              {(activeTab === 'question-maker' || visitedTabs.has('question-maker')) && (
                <div className={activeTab === 'question-maker' ? 'block' : 'hidden'}>
                  <QuestionMakerView
                    questionPapers={state.questionPapers ?? []}
                    classes={state.classes}
                    classMap={classMap}
                    exams={state.exams}
                    settings={state.settings}
                    createdByName={authSession.user.name}
                    onSavePaper={saveQuestionPaper}
                    onDeletePaper={deleteQuestionPaper}
                  />
                </div>
              )}

              {(activeTab === 'id-cards' || visitedTabs.has('id-cards')) && (
                <div className={activeTab === 'id-cards' ? 'block' : 'hidden'}>
                  <IdCardGeneratorView
                    students={state.students}
                    teachers={
                      isAdmin
                        ? state.teachers
                        : loggedTeacher
                        ? [loggedTeacher]
                        : []
                    }
                    classes={state.classes}
                    classMap={classMap}
                    settings={state.settings}
                    onUpdateStudent={isAdmin ? updateStudent : undefined}
                    onSaveTeacher={isAdmin ? saveTeacher : undefined}
                    onDeleteTeacher={isAdmin ? handleDeleteTeacherWithAuth : undefined}
                    onSetTeacherPassword={
                      isAdmin ? handleSetTeacherPassword : undefined
                    }
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'certificates' || visitedTabs.has('certificates')) && (
                <div className={activeTab === 'certificates' ? 'block' : 'hidden'}>
                  <CertificatesView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    settings={state.settings}
                    authToken={authSession?.token}
                    getStudentFinancials={getStudentFinancials}
                    onUpdateStudent={updateStudent}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'fees' || visitedTabs.has('fees')) && (
                <div className={activeTab === 'fees' ? 'block' : 'hidden'}>
                  <FeeCollectionView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    studentMap={studentMap}
                    invoices={state.invoices}
                    transactions={state.transactions}
                    feeRules={state.feeRules}
                    customFeeHeads={state.customFeeHeads}
                    settings={state.settings}
                    preselectedStudentId={feeCollectorStudentId}
                    getStudentFinancials={getStudentFinancials}
                    onCollectMultiplePayments={handleCollectMultiplePaymentsWithSms}
                    onCreateFeeAndPay={handleCreateFeeAndPayWithSms}
                    onBulkGenerateMonthlyTuition={generateMonthlyTuitionForClass}
                    onViewReceipt={setActiveReceipt}
                    onOpenCollectionReports={() => navigateToTab('fee-reports')}
                    authToken={authSession.token}
                    dueTemplate={smsStatus.dueTemplate}
                    autoFeePaidSmsEnabled={smsStatus.autoFeePaidSmsEnabled}
                    onToggleAutoFeePaidSms={handleToggleAutoFeePaidSms}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'fee-reports' || visitedTabs.has('fee-reports')) && (
                <div className={activeTab === 'fee-reports' ? 'block' : 'hidden'}>
                  <FeeCollectionReportsView
                    transactions={state.transactions}
                    invoices={state.invoices}
                    students={state.students}
                    studentMap={studentMap}
                    classes={state.classes}
                    classMap={classMap}
                    settings={state.settings}
                    onViewReceipt={setActiveReceipt}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'fees-setup' || visitedTabs.has('fees-setup')) && (
                <div className={activeTab === 'fees-setup' ? 'block' : 'hidden'}>
                  <FeesSetupView
                    classes={state.classes}
                    students={state.students}
                    feeRules={state.feeRules}
                    customFeeHeads={state.customFeeHeads}
                    settings={state.settings}
                    onSaveFeeRule={saveFeeRule}
                    onDeleteFeeRule={deleteFeeRule}
                    onSaveCustomFeeHead={saveCustomFeeHead}
                    onDeleteCustomFeeHead={deleteCustomFeeHead}
                    onApplyRuleBilling={applyFeeRuleBilling}
                    onUpdateSettings={updateSettings}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'dues' || visitedTabs.has('dues')) && (
                <div className={activeTab === 'dues' ? 'block' : 'hidden'}>
                  <DueTrackerView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    invoices={state.invoices}
                    settings={state.settings}
                    getStudentFinancials={getStudentFinancials}
                    onCollectFee={handleCollectFeeForStudent}
                    onViewStudent={(stu) => handleOpenStudentLookup(stu.id)}
                    authToken={authSession.token}
                    dueTemplate={smsStatus.dueTemplate}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'sms-center' || visitedTabs.has('sms-center')) && (
                <div className={activeTab === 'sms-center' ? 'block' : 'hidden'}>
                  <SmsCenterView
                    students={state.students}
                    classes={state.classes}
                    classMap={classMap}
                    settings={state.settings}
                    authToken={authSession.token}
                    getStudentFinancials={getStudentFinancials}
                    onSmsStatusChanged={() => void refreshSmsStatus()}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'notifications' || visitedTabs.has('notifications')) && (
                <div className={activeTab === 'notifications' ? 'block' : 'hidden'}>
                  <NotificationsAdminView
                    notices={state.settings.notices ?? []}
                    onSaveNotices={(nextNotices) => updateSettings({ notices: nextNotices })}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'website-control' || visitedTabs.has('website-control')) && (
                <div className={activeTab === 'website-control' ? 'block' : 'hidden'}>
                  <WebsiteControlView
                    settings={state.settings}
                    notices={state.settings.notices}
                    publicData={{
                      studentCount: state.students.filter((s) => s.status === 'active').length,
                      teacherCount: state.teachers.filter((t) => t.status === 'active').length,
                      classCount: state.classes.length,
                      teachers: state.teachers
                        .filter((t) => t.status === 'active')
                        .map((t) => ({
                          id: t.id,
                          name: t.name,
                          designation: t.designation,
                          department: t.department,
                          subject: t.subject,
                          photoUrl: t.photoUrl,
                        })),
                      exams: state.exams.slice(0, 6).map((ex) => ({
                        id: ex.id,
                        name: ex.name,
                        academicYear: ex.academicYear,
                        subjects: ex.subjects.map((sub) => ({
                          id: sub.id,
                          subjectName: sub.subjectName,
                          examDate: sub.examDate,
                          startTime: sub.startTime,
                          endTime: sub.endTime,
                        })),
                      })),
                      classNames: state.classes.map((c) => c.name).filter(Boolean),
                    }}
                    authToken={authSession?.token}
                    onUpdateSettings={updateSettings}
                    onSaveWebsiteSettings={async (patch) => {
                      const res = await saveWebsiteSettings(patch);
                      if (res.ok) {
                        loadPublicBranding();
                      }
                      return res;
                    }}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'security' || visitedTabs.has('security')) && (
                <div className={activeTab === 'security' ? 'block' : 'hidden'}>
                  <SecurityFirewallView authToken={authSession?.token} />
                </div>
              )}

              {isAdmin && (activeTab === 'backup' || visitedTabs.has('backup')) && (
                <div className={activeTab === 'backup' ? 'block' : 'hidden'}>
                  <BackupManagementView
                    state={state}
                    onRestoreState={(newState) => {
                      if (typeof window !== 'undefined') {
                        localStorage.setItem('campusledger_data_v2', JSON.stringify(newState));
                        window.location.reload();
                      }
                    }}
                  />
                </div>
              )}

              {isAdmin && (activeTab === 'setup' || visitedTabs.has('setup')) && (
                <div className={activeTab === 'setup' ? 'block' : 'hidden'}>
                  <ClassesSetupView
                    classes={state.classes}
                    students={state.students}
                    teachers={state.teachers}
                    settings={state.settings}
                    onSaveClass={saveClass}
                    onDeleteClass={deleteClass}
                    onOpenPromote={handleOpenPromote}
                    onSaveTeacher={saveTeacher}
                    onDeleteTeacher={handleDeleteTeacherWithAuth}
                    onSetTeacherPassword={handleSetTeacherPassword}
                    onUpdateSettings={updateSettings}
                    onResetDemoData={resetDemoData}
                  />
                </div>
              )}
            </Suspense>
          </SectionErrorBoundary>
        </main>
      </div>

      {/* On-Demand Lazy Modals */}

      {isAdmin && activeReceipt && (
        <SectionErrorBoundary sectionName="Money Receipt">
          <Suspense fallback={null}>
            <ReceiptModal
              receipt={activeReceipt}
              student={receiptStudent}
              collegeClass={receiptClass}
              invoice={receiptInvoice}
              settings={state.settings}
              remainingDue={receiptRemainingDue}
              onClose={() => setActiveReceipt(null)}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {isAdmin && promoteModalOpen && (
        <SectionErrorBoundary sectionName="Promote Students">
          <Suspense fallback={null}>
            <PromoteStudentsModal
              isOpen={promoteModalOpen}
              classes={state.classes}
              students={state.students}
              academicYears={state.settings.academicYears}
              defaultSession={state.settings.academicSession}
              initialFromClassId={promoteFromClassId}
              onClose={() => setPromoteModalOpen(false)}
              onPromote={(params) => {
                const count = promoteStudents(params);
                if (count > 0) {
                  const targetName =
                    params.targetClassId === 'GRADUATE'
                      ? 'Graduated'
                      : classMap.get(params.targetClassId)?.name ?? 'next class';
                  setGlobalToast(
                    `Promoted ${count} student(s) to ${targetName} (${params.targetSession}).`
                  );
                  setTimeout(() => setGlobalToast(''), 4000);
                }
                return count;
              }}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}

      {isAdmin && bulkAdmissionModalOpen && (
        <SectionErrorBoundary sectionName="Bulk Admission">
          <Suspense fallback={null}>
            <BulkAdmissionModal
              isOpen={bulkAdmissionModalOpen}
              classes={state.classes}
              existingStudents={state.students}
              feeRules={state.feeRules}
              currencySymbol={state.settings.currencySymbol}
              defaultSession={state.settings.academicSession}
              onClose={() => setBulkAdmissionModalOpen(false)}
              onBulkAdmit={(items) => {
                const res = admitStudentsBulk(items);
                if (res.students.length > 0) {
                  navigateToTab('admissions');
                  setGlobalToast(
                    `Bulk admitted ${res.students.length} student(s)${
                      res.invoices.length > 0
                        ? ` with ${res.invoices.length} invoice(s)`
                        : ''
                    }${
                      res.receipts.length > 0
                        ? ` and ${res.receipts.length} payment receipt(s)`
                        : ''
                    }.`
                  );
                  setTimeout(() => setGlobalToast(''), 5000);
                }
                return res;
              }}
            />
          </Suspense>
        </SectionErrorBoundary>
      )}
    </div>
  );
}
