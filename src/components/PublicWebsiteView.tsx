import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  GraduationCap,
  Home,
  Image as ImageIcon,
  Loader2,
  LogIn,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  Phone,
  PlayCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Shirt,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import type {
  CollegeSettings,
  PublicWebsiteData,
  ScrollingNotice,
  UserRole,
  WebsiteGalleryItem,
  WebsiteNoticeItem,
  WebsiteVideoItem,
} from '../types/college';
import { resolveWebsiteConfig } from '../utils/websiteDefaults';

export type LoginOptionTarget = 'admin' | 'staff' | 'student' | 'teacher';

interface PublicWebsiteViewProps {
  settings: CollegeSettings;
  publicNotices?: ScrollingNotice[];
  publicData?: PublicWebsiteData | null;
  onSelectLogin: (role: UserRole, context: LoginOptionTarget) => void;
  previewMode?: boolean;
  onExitPreview?: () => void;
}

type ActivePage =
  | 'home'
  | 'about'
  | 'academic'
  | 'dress-code'
  | 'gallery'
  | 'admission'
  | 'contact';

type AboutSubTab = 'overview' | 'history' | 'mission' | 'leadership' | 'governing';
type AcademicSubTab = 'divisions' | 'faculty' | 'exams' | 'downloads';
type MediaSubTab = 'photos' | 'videos';
type NoticeCategoryFilter = 'All' | WebsiteNoticeItem['category'];

const VALID_PAGES: ActivePage[] = [
  'home',
  'about',
  'academic',
  'dress-code',
  'gallery',
  'admission',
  'contact',
];

function parseHashPage(): ActivePage {
  if (typeof window === 'undefined') return 'home';
  const raw = window.location.hash.replace(/^#/, '');
  if (raw.startsWith('page=')) {
    const val = raw.slice(5) as ActivePage;
    if (VALID_PAGES.includes(val)) return val;
  }
  if (VALID_PAGES.includes(raw as ActivePage)) {
    return raw as ActivePage;
  }
  return 'home';
}

function safeExternalUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractYoutubeId(rawUrl: string): string | null {
  const url = rawUrl.trim();
  const shortMatch = url.match(/youtu\.be\/([a-zA-Z0-9_-]{6,})/);
  if (shortMatch) return shortMatch[1];
  const watchMatch = url.match(/[?&]v=([a-zA-Z0-9_-]{6,})/);
  if (watchMatch) return watchMatch[1];
  const embedMatch = url.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{6,})/);
  if (embedMatch) return embedMatch[1];
  return null;
}

const SITE_EASE = [0.22, 1, 0.36, 1] as const;
const SECTION_VIEWPORT = { once: true, amount: 'some' as const };

const revealUp = (delay = 0, distance = 18) => ({
  initial: { opacity: 0, y: distance },
  whileInView: { opacity: 1, y: 0 },
  viewport: SECTION_VIEWPORT,
  transition: { duration: 0.52, delay, ease: SITE_EASE },
});

const dropdownVariants = {
  initial: { opacity: 0, y: -6, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -4, scale: 0.98 },
  transition: { duration: 0.18, ease: SITE_EASE },
};

const pageTransitionVariants = {
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.28, ease: SITE_EASE },
};

const modalBackdropTransition = { duration: 0.2, ease: 'easeOut' as const };
const modalCardVariants = {
  initial: { opacity: 0, scale: 0.95, y: 14 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.96, y: 10 },
  transition: { duration: 0.24, ease: SITE_EASE },
};

export function PublicWebsiteView({
  settings,
  publicNotices,
  publicData,
  onSelectLogin,
  previewMode = false,
  onExitPreview,
}: PublicWebsiteViewProps) {
  const config = useMemo(() => resolveWebsiteConfig(settings), [settings]);
  const [lang, setLang] = useState<'bn' | 'en'>(config.defaultLanguage || 'bn');
  const [slideIdx, setSlideIdx] = useState(0);

  // Separate Page Routing State
  const [activePage, setActivePage] = useState<ActivePage>(() =>
    previewMode ? 'home' : parseHashPage()
  );

  // Interactive navigation & dropdown state
  const [openNavDropdown, setOpenNavDropdown] = useState<string | null>(null);
  const [loginDropdownOpen, setLoginDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Dynamic section sub-tabs & filters
  const [aboutTab, setAboutTab] = useState<AboutSubTab>('overview');
  const [noticeCategory, setNoticeCategory] = useState<NoticeCategoryFilter>('All');
  const [noticeSearch, setNoticeSearch] = useState('');
  const [academicTab, setAcademicTab] = useState<AcademicSubTab>('divisions');
  const [facultyDeptFilter, setFacultyDeptFilter] = useState<string>('ALL');
  const [mediaTab, setMediaTab] = useState<MediaSubTab>('photos');

  // Modals & lightbox
  const [selectedNotice, setSelectedNotice] = useState<WebsiteNoticeItem | null>(null);
  const [allNoticesModalOpen, setAllNoticesModalOpen] = useState(false);
  const [admissionModalOpen, setAdmissionModalOpen] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [activeVideo, setActiveVideo] = useState<WebsiteVideoItem | null>(null);

  // Dynamic Admission Inquiry form state
  const [inqStudentName, setInqStudentName] = useState('');
  const [inqGuardianName, setInqGuardianName] = useState('');
  const [inqPhone, setInqPhone] = useState('');
  const [inqClass, setInqClass] = useState('');
  const [inqPrevSchool, setInqPrevSchool] = useState('');
  const [inqMessage, setInqMessage] = useState('');
  const [inqSubmitting, setInqSubmitting] = useState(false);
  const [inqSuccess, setInqSuccess] = useState('');
  const [inqError, setInqError] = useState('');

  // 5-minute SMS OTP verification state
  const [otpStep, setOtpStep] = useState<'form' | 'verify'>('form');
  const [otpId, setOtpId] = useState('');
  const [otpMaskedPhone, setOtpMaskedPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpExpiresAtMs, setOtpExpiresAtMs] = useState<number | null>(null);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [otpResendUntilMs, setOtpResendUntilMs] = useState<number | null>(null);
  const [otpResendSeconds, setOtpResendSeconds] = useState(0);
  const [otpResending, setOtpResending] = useState(false);

  useEffect(() => {
    if (otpStep !== 'verify' || !otpExpiresAtMs) return;
    const syncTimers = () => {
      const now = Date.now();
      setOtpSecondsLeft(Math.max(0, Math.ceil((otpExpiresAtMs - now) / 1000)));
      if (otpResendUntilMs) {
        setOtpResendSeconds(Math.max(0, Math.ceil((otpResendUntilMs - now) / 1000)));
      } else {
        setOtpResendSeconds(0);
      }
    };
    syncTimers();
    const timer = window.setInterval(syncTimers, 1000);
    return () => window.clearInterval(timer);
  }, [otpStep, otpExpiresAtMs, otpResendUntilMs]);

  const headerRef = useRef<HTMLElement | null>(null);
  const themeColor = config.themeColor || '#16277a';

  useEffect(() => {
    setLang(config.defaultLanguage || 'bn');
  }, [config.defaultLanguage]);

  // Browser back/forward hash navigation support
  useEffect(() => {
    if (previewMode || typeof window === 'undefined') return;
    const onHashChange = () => {
      setActivePage(parseHashPage());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [previewMode]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setLoginDropdownOpen(false);
        setOpenNavDropdown(null);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const slides = config.heroSlides;
  const safeSlideIdx = slides.length > 0 ? slideIdx % slides.length : 0;
  const activeSlide = slides[safeSlideIdx];

  useEffect(() => {
    if (activePage !== 'home' || slides.length <= 1) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [activePage, slides.length]);

  const combinedNotices = useMemo(() => {
    const siteNotices = (config.notices ?? []).filter((n) => n.isActive);
    const portalNotices: WebsiteNoticeItem[] = (publicNotices ?? settings.notices ?? [])
      .filter((n) => n.isActive && (n.target === 'both' || n.target === 'student'))
      .map((n) => ({
        id: `portal_${n.id}`,
        titleEn: n.title || n.message,
        titleBn: n.title || n.message,
        detailsEn: n.message,
        detailsBn: n.message,
        date:
          (n.updatedAt || n.createdAt || '').slice(0, 10) ||
          new Date().toISOString().slice(0, 10),
        category: n.priority === 'urgent' ? 'Admission' : 'Notice',
        isTicker: true,
        isActive: true,
      }));
    return [...siteNotices, ...portalNotices].sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [config.notices, publicNotices, settings.notices]);

  const filteredNotices = useMemo(() => {
    const q = noticeSearch.trim().toLowerCase();
    return combinedNotices.filter((n) => {
      if (noticeCategory !== 'All' && n.category !== noticeCategory) return false;
      if (!q) return true;
      return (
        n.titleEn.toLowerCase().includes(q) ||
        n.titleBn.toLowerCase().includes(q) ||
        n.detailsEn.toLowerCase().includes(q) ||
        n.detailsBn.toLowerCase().includes(q)
      );
    });
  }, [combinedNotices, noticeCategory, noticeSearch]);

  const admissionNotices = useMemo(
    () => combinedNotices.filter((n) => n.category === 'Admission'),
    [combinedNotices]
  );

  const tickerNotices = useMemo(() => {
    const items = combinedNotices.filter((n) => n.isTicker);
    return items.length > 0 ? items : combinedNotices;
  }, [combinedNotices]);

  const facultyList = publicData?.teachers ?? [];
  const facultyDepts = useMemo(() => {
    const set = new Set<string>();
    facultyList.forEach((t) => {
      if (t.department?.trim()) set.add(t.department.trim());
    });
    return Array.from(set);
  }, [facultyList]);

  const filteredFaculty = useMemo(() => {
    if (facultyDeptFilter === 'ALL') return facultyList;
    return facultyList.filter((t) => t.department?.trim() === facultyDeptFilter);
  }, [facultyList, facultyDeptFilter]);

  const t = useCallback(
    (enText: string, bnText: string) => (lang === 'bn' ? bnText || enText : enText || bnText),
    [lang]
  );

  const navigateTo = useCallback(
    (
      page: ActivePage,
      opts?: {
        aboutTab?: AboutSubTab;
        academicTab?: AcademicSubTab;
        mediaTab?: MediaSubTab;
      }
    ) => {
      if (opts?.aboutTab) setAboutTab(opts.aboutTab);
      if (opts?.academicTab) setAcademicTab(opts.academicTab);
      if (opts?.mediaTab) setMediaTab(opts.mediaTab);

      setActivePage(page);
      setMobileMenuOpen(false);
      setOpenNavDropdown(null);
      setLoginDropdownOpen(false);

      if (!previewMode && typeof window !== 'undefined') {
        const nextHash = page === 'home' ? '#page=home' : `#page=${page}`;
        if (window.location.hash !== nextHash) {
          window.history.pushState(null, '', nextHash);
        }
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [previewMode]
  );

  const handleLoginChoice = (role: UserRole, context: LoginOptionTarget) => {
    setLoginDropdownOpen(false);
    setOpenNavDropdown(null);
    setMobileMenuOpen(false);
    onSelectLogin(role, context);
  };

  const formatOtpCountdown = (sec: number) => {
    const clamped = Math.max(0, Math.floor(sec));
    const m = Math.floor(clamped / 60);
    const s = clamped % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const resetOtpFlow = (keepFormFields = true) => {
    setOtpStep('form');
    setOtpId('');
    setOtpMaskedPhone('');
    setOtpCode('');
    setOtpExpiresAtMs(null);
    setOtpSecondsLeft(0);
    setOtpResendUntilMs(null);
    setOtpResendSeconds(0);
    if (!keepFormFields) {
      setInqStudentName('');
      setInqGuardianName('');
      setInqPhone('');
      setInqClass('');
      setInqPrevSchool('');
      setInqMessage('');
    }
  };

  const normalizeOtpInput = (raw: string) =>
    raw
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/\D/g, '')
      .slice(0, 6);

  const requestAdmissionOtp = async (isResend = false) => {
    setInqError('');
    setInqSuccess('');

    const phoneDigits = inqPhone
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/\D/g, '');
    if (!inqStudentName.trim() || !inqGuardianName.trim() || !inqPhone.trim() || !inqClass.trim()) {
      setInqError(
        t(
          'Please fill in Student Name, Guardian Name, Mobile Number, and Class.',
          'অনুগ্রহ করে শিক্ষার্থীর নাম, অভিভাবকের নাম, মোবাইল নম্বর এবং শ্রেণি পূরণ করুন।'
        )
      );
      return;
    }
    if (phoneDigits.length < 8) {
      setInqError(
        t(
          'Please enter a valid mobile number to receive the OTP SMS.',
          'OTP SMS পাওয়ার জন্য সঠিক মোবাইল নম্বর লিখুন।'
        )
      );
      return;
    }

    if (previewMode) {
      setInqSuccess(
        t(
          'Preview mode: form validated. Live site will send a 5-minute OTP via SMS.',
          'প্রিভিউ মোড: ফরম যাচাই হয়েছে। লাইভ সাইটে ৫ মিনিটের SMS OTP পাঠানো হবে।'
        )
      );
      return;
    }

    if (isResend) setOtpResending(true);
    else setInqSubmitting(true);

    try {
      const res = await fetch('/api/public/admission-inquiry/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentName: inqStudentName.trim(),
          guardianName: inqGuardianName.trim(),
          phone: inqPhone.trim(),
          applyingClass: inqClass.trim(),
          previousSchool: inqPrevSchool.trim(),
          message: inqMessage.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        otpId?: string;
        maskedPhone?: string;
        expiresAt?: string;
        expiresInSeconds?: number;
        resendCooldownSeconds?: number;
        retryAfterSeconds?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.otpId) {
        if (data.retryAfterSeconds && otpStep === 'verify') {
          setOtpResendUntilMs(Date.now() + data.retryAfterSeconds * 1000);
          setOtpResendSeconds(data.retryAfterSeconds);
        }
        setInqError(
          data.error ||
            t('Could not send OTP SMS. Please try again.', 'OTP SMS পাঠানো যায়নি। আবার চেষ্টা করুন।')
        );
        return;
      }

      // Use relative durations from server so device clock skew can never prematurely expire the OTP
      const now = Date.now();
      const ttlSec =
        typeof data.expiresInSeconds === 'number' && data.expiresInSeconds > 0
          ? data.expiresInSeconds
          : 300;
      const resendSec =
        typeof data.resendCooldownSeconds === 'number' && data.resendCooldownSeconds > 0
          ? data.resendCooldownSeconds
          : 600;
      const expMs = now + ttlSec * 1000;
      const resendMs = now + resendSec * 1000;

      setOtpId(data.otpId);
      setOtpMaskedPhone(data.maskedPhone || inqPhone.trim());
      setOtpCode('');
      setOtpExpiresAtMs(expMs);
      setOtpSecondsLeft(ttlSec);
      setOtpResendUntilMs(resendMs);
      setOtpResendSeconds(resendSec);
      setOtpStep('verify');
      setInqSuccess(
        isResend
          ? t(
              'A new 6-digit OTP has been sent to your phone. Valid for 5 minutes.',
              'আপনার মোবাইলে নতুন ৬ সংখ্যার OTP পাঠানো হয়েছে। সময়সীমা ৫ মিনিট।'
            )
          : t(
              'A 6-digit verification OTP has been sent to your mobile number. Enter it within 5 minutes.',
              'আপনার মোবাইল নম্বরে ৬ সংখ্যার ভেরিফিকেশন OTP পাঠানো হয়েছে। ৫ মিনিটের মধ্যে কোডটি বসান।'
            )
      );
    } catch {
      setInqError(
        t('Network error. Please try again.', 'নেটওয়ার্ক ত্রুটি, অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      setInqSubmitting(false);
      setOtpResending(false);
    }
  };

  const handleInquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await requestAdmissionOtp(false);
  };

  const handleVerifyOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setInqError('');
    setInqSuccess('');

    const cleanOtp = normalizeOtpInput(otpCode);
    if (cleanOtp.length !== 6) {
      setInqError(
        t(
          'Please enter the complete 6-digit OTP code.',
          'অনুগ্রহ করে সম্পূর্ণ ৬ সংখ্যার OTP কোডটি লিখুন।'
        )
      );
      return;
    }
    if (otpSecondsLeft <= 0) {
      setInqError(
        otpResendSeconds > 0
          ? t(
              `OTP expired (5-minute limit). You can resend a new OTP in ${formatOtpCountdown(otpResendSeconds)}.`,
              `OTP-এর ৫ মিনিট সময় শেষ হয়ে গেছে। নতুন OTP ${formatOtpCountdown(otpResendSeconds)} পর আবার পাঠানো যাবে।`
            )
          : t(
              'OTP expired (5-minute limit). Please click Resend OTP to get a new code.',
              'OTP-এর ৫ মিনিট সময় শেষ হয়ে গেছে। নতুন কোড পেতে "আবার OTP পাঠান" বাটনে ক্লিক করুন।'
            )
      );
      return;
    }

    setInqSubmitting(true);
    try {
      const res = await fetch('/api/public/admission-inquiry/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          otpId,
          otp: cleanOtp,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        smsSent?: boolean;
        code?: string;
        retryAfterSeconds?: number;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        if (data.code === 'OTP_EXPIRED') {
          setOtpSecondsLeft(0);
        }
        if (typeof data.retryAfterSeconds === 'number' && data.retryAfterSeconds > 0) {
          setOtpResendUntilMs(Date.now() + data.retryAfterSeconds * 1000);
          setOtpResendSeconds(data.retryAfterSeconds);
        }
        setInqError(
          data.error ||
            t('OTP verification failed. Please check the code.', 'OTP যাচাই করা যায়নি। কোডটি আবার যাচাই করুন।')
        );
        return;
      }

      setInqSuccess(
        data.smsSent
          ? t(
              'Mobile OTP verified! Your online admission application has been submitted and a confirmation SMS has been sent.',
              'মোবাইল OTP যাচাই সম্পন্ন হয়েছে! আপনার অনলাইন ভর্তি আবেদন সফলভাবে জমা হয়েছে এবং কনফার্মেশন SMS পাঠানো হয়েছে।'
            )
          : t(
              'Mobile OTP verified! Your online admission application has been submitted. The campus office will contact you soon.',
              'মোবাইল OTP যাচাই সম্পন্ন হয়েছে! আপনার অনলাইন ভর্তি আবেদন সফলভাবে জমা হয়েছে। অফিস থেকে শীঘ্রই যোগাযোগ করা হবে।'
            )
      );
      resetOtpFlow(false);
    } catch {
      setInqError(
        t('Network error. Please try again.', 'নেটওয়ার্ক ত্রুটি, অনুগ্রহ করে আবার চেষ্টা করুন।')
      );
    } finally {
      setInqSubmitting(false);
    }
  };

  const institutionalCodes = [
    settings.address,
    config.schoolCode
      ? `${lang === 'bn' ? 'স্কুল কোড-' : 'School Code-'}${config.schoolCode}`
      : '',
    config.collegeCode
      ? `${lang === 'bn' ? 'কলেজ কোড-' : 'College Code-'}${config.collegeCode}`
      : '',
    settings.eiinCode
      ? `${lang === 'bn' ? 'ইআইআইএন-' : 'EIIN-'}${settings.eiinCode}`
      : '',
  ]
    .filter(Boolean)
    .join(', ');

  const loginMenuItems: {
    context: LoginOptionTarget;
    role: UserRole;
    labelEn: string;
    labelBn: string;
    subEn: string;
    subBn: string;
    icon: typeof ShieldCheck;
  }[] = [
    {
      context: 'admin',
      role: 'admin',
      labelEn: 'Admin Login',
      labelBn: 'অ্যাডমিন লগইন',
      subEn: 'Full campus management',
      subBn: 'সম্পূর্ণ ক্যাম্পাস পরিচালনা',
      icon: ShieldCheck,
    },
    {
      context: 'staff',
      role: 'teacher',
      labelEn: 'Staff Login',
      labelBn: 'স্টাফ লগইন',
      subEn: 'Office & academic staff portal',
      subBn: 'অফিস ও স্টাফ পোর্টাল',
      icon: UserCheck,
    },
    {
      context: 'student',
      role: 'student',
      labelEn: 'Student Login',
      labelBn: 'স্টুডেন্ট লগইন',
      subEn: 'Fees, receipts & admit card',
      subBn: 'ফি, রসিদ ও প্রবেশপত্র',
      icon: GraduationCap,
    },
    {
      context: 'teacher',
      role: 'teacher',
      labelEn: 'Teacher Login',
      labelBn: 'টিচার লগইন',
      subEn: 'Attendance, exams & questions',
      subBn: 'হাজিরা, পরীক্ষা ও প্রশ্নপত্র',
      icon: Users,
    },
  ];

  const pageMeta: Record<ActivePage, { en: string; bn: string; subEn: string; subBn: string }> = {
    home: {
      en: 'Home',
      bn: 'হোম',
      subEn: settings.collegeSubtitle,
      subBn: settings.collegeSubtitle,
    },
    about: {
      en: 'About Us',
      bn: 'আমাদের সম্পর্কে',
      subEn: 'Institution overview, history, mission, leadership messages & governing body.',
      subBn: 'প্রতিষ্ঠান পরিচিতি, ইতিহাস, লক্ষ্য ও উদ্দেশ্য, বাণী এবং পরিচালনা পর্ষদ।',
    },
    academic: {
      en: 'Academic Portal',
      bn: 'একাডেমিক',
      subEn: 'Divisions, live faculty directory, exam routine, syllabus & academic calendar.',
      subBn: 'বিভাগসমূহ, শিক্ষকমণ্ডলী, পরীক্ষার রুটিন এবং সিলেবাস ও একাডেমিক ক্যালেন্ডার।',
    },
    'dress-code': {
      en: 'College Dress Code',
      bn: 'কলেজের পোশাকবিধি',
      subEn: 'Official campus uniform rules and student identity guidelines.',
      subBn: 'শিক্ষার্থীদের নির্ধারিত পোশাকবিধি ও ক্যাম্পাস আচরণ নির্দেশনা।',
    },
    gallery: {
      en: 'Photo & Video Gallery',
      bn: 'গ্যালারি',
      subEn: 'Campus life, cultural events, academic moments & video highlights.',
      subBn: 'ক্যাম্পাস জীবন, জাতীয় দিবস ও শিক্ষা কার্যক্রমের স্থিরচিত্র ও ভিডিও।',
    },
    admission: {
      en: 'Admission Notice & Apply',
      bn: 'এডমিশন নোটিশ',
      subEn: 'Latest admission circular, available classes & online inquiry form.',
      subBn: 'ভর্তি বিজ্ঞপ্তি, নির্ধারিত শ্রেণি ও অনলাইন ভর্তি আবেদন ফরম।',
    },
    contact: {
      en: 'Contact & Portal Access',
      bn: 'যোগাযোগ',
      subEn: 'Campus address, office hours, helpline & role-based sign in.',
      subBn: 'ক্যাম্পাসের ঠিকানা, অফিস সময়, হেল্পলাইন ও পোর্টাল লগইন।',
    },
  };

  const quickNavChips: { id: ActivePage; en: string; bn: string }[] = [
    { id: 'home', en: 'Home', bn: 'হোম' },
    { id: 'about', en: 'About Us', bn: 'আমাদের সম্পর্কে' },
    { id: 'academic', en: 'Academic', bn: 'একাডেমিক' },
    { id: 'dress-code', en: 'Dress Code', bn: 'কলেজের পোশাকবিধি' },
    { id: 'gallery', en: 'Gallery', bn: 'গ্যালারি' },
    { id: 'admission', en: 'Admission Notice', bn: 'এডমিশন নোটিশ' },
    { id: 'contact', en: 'Contact', bn: 'যোগাযোগ' },
  ];

  const lightboxItem: WebsiteGalleryItem | null =
    lightboxIdx !== null && config.gallery[lightboxIdx] ? config.gallery[lightboxIdx] : null;

  const renderPageBanner = (page: Exclude<ActivePage, 'home'>) => {
    const meta = pageMeta[page];
    const bannerGradientByPage: Record<Exclude<ActivePage, 'home'>, string> = {
      about: `linear-gradient(120deg, ${themeColor} 0%, #3730a3 55%, #0f4c5c 100%)`,
      academic: 'linear-gradient(120deg, #0f766e 0%, #0369a1 55%, #1e3a8a 100%)',
      'dress-code': `linear-gradient(120deg, #1d4ed8 0%, ${themeColor} 55%, #4338ca 100%)`,
      gallery: 'linear-gradient(120deg, #4338ca 0%, #7e22ce 55%, #be185d 100%)',
      admission: 'linear-gradient(120deg, #9f1239 0%, #be123c 45%, #1e3a8a 100%)',
      contact: 'linear-gradient(120deg, #0c4a6e 0%, #0f766e 55%, #1e3a8a 100%)',
    };
    return (
      <section
        style={{ background: bannerGradientByPage[page] }}
        className="border-t border-white/15 text-white overflow-hidden relative"
      >
        <div
          className="h-[3px] w-full bg-gradient-to-r from-amber-300 via-yellow-200 to-emerald-300 opacity-90"
          aria-hidden="true"
        />
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: SITE_EASE }}
          className="mx-auto max-w-[1280px] px-4 py-7 sm:px-6 sm:py-9"
        >
          <div className="flex items-center gap-2 text-xs text-amber-200">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="inline-flex items-center gap-1 hover:text-white cursor-pointer transition-colors"
            >
              <Home className="h-3.5 w-3.5" />
              <span>{t('Home', 'হোম')}</span>
            </button>
            <ChevronRight className="h-3.5 w-3.5 opacity-70" />
            <span className="font-semibold text-white">{t(meta.en, meta.bn)}</span>
          </div>
          <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
            {t(meta.en, meta.bn)}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-blue-50/90 max-w-2xl">
            {t(meta.subEn, meta.subBn)}
          </p>
        </motion.div>
      </section>
    );
  };

  const renderNoticeTicker = () => (
    <div
      style={{
        background: `linear-gradient(90deg, ${themeColor} 0%, #1e40af 45%, #0f766e 100%)`,
      }}
      className="campus-marquee-wrapper relative flex items-center overflow-hidden border-y border-amber-300/40 text-white shadow-sm"
    >
      <div className="relative z-10 shrink-0 bg-gradient-to-r from-amber-400 to-yellow-300 px-3 sm:px-4 py-2.5 text-[11px] sm:text-xs font-extrabold text-slate-950 shadow-sm">
        {t('Latest', 'সর্বশেষ')}
      </div>
      <div className="flex-1 overflow-hidden py-2.5">
        {tickerNotices.length > 0 ? (
          <div className="campus-marquee-track items-center gap-10">
            {[...tickerNotices, ...tickerNotices].map((notice, index) => (
              <button
                key={`${notice.id}_${index}`}
                type="button"
                onClick={() => setSelectedNotice(notice)}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white hover:text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{t(notice.titleEn, notice.titleBn)}</span>
                <span className="text-amber-300/90" aria-hidden="true">
                  •
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="mx-auto max-w-[1280px] px-4 text-xs sm:text-sm font-medium text-blue-50">
            {settings.collegeName} — {settings.collegeSubtitle}
          </div>
        )}
      </div>
    </div>
  );

  const renderNoticeBoardCard = () => {
    const categoryActiveClass: Record<NoticeCategoryFilter, string> = {
      All: 'bg-indigo-600 text-white shadow-xs',
      Notice: 'bg-blue-600 text-white shadow-xs',
      Admission: 'bg-rose-600 text-white shadow-xs',
      Exam: 'bg-amber-600 text-white shadow-xs',
      Event: 'bg-emerald-600 text-white shadow-xs',
      Recruitment: 'bg-violet-600 text-white shadow-xs',
    };
    const categoryTextClass: Record<WebsiteNoticeItem['category'], string> = {
      Notice: 'text-blue-700',
      Admission: 'text-rose-700',
      Exam: 'text-amber-700',
      Event: 'text-emerald-700',
      Recruitment: 'text-violet-700',
    };
    return (
    <motion.aside
      {...revealUp(0.08)}
      className="overflow-hidden rounded-2xl border border-rose-100/90 bg-white shadow-sm"
    >
      <div
        className="h-1.5 w-full bg-gradient-to-r from-rose-500 via-amber-500 to-orange-500"
        aria-hidden="true"
      />
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white shadow-xs">
              <Megaphone className="h-4.5 w-4.5" />
            </span>
            <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 truncate">
              {t('Notice Board', 'নোটিশ বোর্ড')}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setAllNoticesModalOpen(true)}
            className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t('View All', 'সব দেখুন')}
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-3 flex flex-wrap gap-1 rounded-lg bg-slate-100/90 p-1">
          {(['All', 'Notice', 'Admission', 'Exam', 'Event'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setNoticeCategory(cat)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all duration-200 cursor-pointer ${
                noticeCategory === cat
                  ? categoryActiveClass[cat]
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Quick Notice Search */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={noticeSearch}
            onChange={(e) => setNoticeSearch(e.target.value)}
            placeholder={t('Search notices...', 'নোটিশ খুঁজুন...')}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-800 transition-colors focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        {filteredNotices.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            {t('No matching notices found.', 'কোনো নোটিশ পাওয়া যায়নি।')}
          </div>
        ) : (
          <motion.div
            key={`${noticeCategory}_${noticeSearch}`}
            initial={{ opacity: 0.4, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: SITE_EASE }}
            className="mt-3 max-h-[360px] divide-y divide-slate-100 overflow-y-auto pr-1"
          >
            {filteredNotices.slice(0, 8).map((notice, idx) => (
              <motion.button
                key={notice.id}
                type="button"
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.26, delay: Math.min(idx * 0.035, 0.2), ease: SITE_EASE }}
                onClick={() => setSelectedNotice(notice)}
                className="block w-full py-3 text-left transition-colors hover:bg-indigo-50/60 rounded-lg px-2 -mx-1 cursor-pointer"
              >
                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                  <Calendar className="h-3 w-3 shrink-0 text-indigo-500" />
                  <span className="font-mono tabular-nums">{notice.date}</span>
                  <span aria-hidden="true">·</span>
                  <span className={`font-semibold ${categoryTextClass[notice.category]}`}>
                    {notice.category}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-800 line-clamp-2">
                  {t(notice.titleEn, notice.titleBn)}
                </p>
              </motion.button>
            ))}
          </motion.div>
        )}
      </div>
    </motion.aside>
    );
  };

  const renderLeadershipSplit = () => (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 items-stretch">
      {/* Message from Chairman */}
      <motion.div
        {...revealUp(0)}
        className="flex flex-col justify-between overflow-hidden rounded-2xl border border-amber-200/70 bg-gradient-to-br from-white via-white to-amber-50/60 shadow-sm transition-shadow duration-300 hover:shadow-md"
      >
        <div
          className="h-1.5 w-full bg-gradient-to-r from-indigo-700 via-amber-500 to-orange-400"
          aria-hidden="true"
        />
        <div className="p-5 sm:p-7 flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="mx-auto sm:mx-0 flex h-32 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 ring-2 ring-amber-100">
            {config.chairmanPhotoUrl ? (
              <img
                src={config.chairmanPhotoUrl}
                alt={config.chairmanName || 'Chairman'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-top transition-transform duration-500 hover:scale-105"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-2 text-center text-amber-700">
                <Building2 className="h-8 w-8" />
                <span className="mt-1 text-[10px] font-semibold">
                  {t('Chairman', 'চেয়ারম্যান')}
                </span>
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-indigo-950">
              {t(
                config.chairmanMessageTitleEn || 'Message From The Chairman',
                config.chairmanMessageTitleBn || 'চেয়ারম্যানের বাণী'
              )}
            </h3>
            <p className="mt-1 text-xs font-semibold text-amber-800">
              {config.chairmanName || t('Honorable Chairman', 'মাননীয় চেয়ারম্যান')} ·{' '}
              {t(
                config.chairmanDesignationEn || 'Chairman, Governing Body',
                config.chairmanDesignationBn || 'চেয়ারম্যান, গভর্নিং বডি'
              )}
            </p>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 text-left">
              {t(config.chairmanMessageEn || '', config.chairmanMessageBn || '')}
            </p>
          </div>
        </div>
      </motion.div>

      {/* Message from Principal */}
      <motion.div
        {...revealUp(0.1)}
        className="flex flex-col justify-between overflow-hidden rounded-2xl border border-teal-200/70 bg-gradient-to-br from-white via-white to-teal-50/60 shadow-sm transition-shadow duration-300 hover:shadow-md"
      >
        <div
          className="h-1.5 w-full bg-gradient-to-r from-teal-600 via-sky-500 to-indigo-600"
          aria-hidden="true"
        />
        <div className="p-5 sm:p-7 flex flex-col gap-4 sm:flex-row sm:items-start">
          <div className="mx-auto sm:mx-0 flex h-32 w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-teal-200 bg-gradient-to-br from-sky-50 to-teal-50 ring-2 ring-teal-100">
            {config.principalPhotoUrl ? (
              <img
                src={config.principalPhotoUrl}
                alt={settings.principalName || 'Principal'}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-top transition-transform duration-500 hover:scale-105"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-2 text-center text-teal-700">
                <GraduationCap className="h-8 w-8" />
                <span className="mt-1 text-[10px] font-semibold">
                  {t('Principal', 'অধ্যক্ষ')}
                </span>
              </div>
            )}
          </div>
          <div className="min-w-0 flex-1 text-center sm:text-left">
            <h3 className="font-display text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              {t(config.principalMessageTitleEn, config.principalMessageTitleBn)}
            </h3>
            <p className="mt-1 text-xs font-semibold text-teal-800">
              {settings.principalName || t('Principal', 'অধ্যক্ষ')} · {settings.collegeName}
            </p>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 text-left">
              {t(config.principalMessageEn, config.principalMessageBn)}
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );

  const renderStatsStrip = () => {
    const studentsValue = config.statStudentsValue?.trim()
      ? config.statStudentsValue.trim()
      : publicData && publicData.studentCount > 0
      ? `${publicData.studentCount}+`
      : '—';

    const teachersValue = config.statTeachersValue?.trim()
      ? config.statTeachersValue.trim()
      : publicData && publicData.teacherCount > 0
      ? `${publicData.teacherCount}+`
      : '—';

    const classesValue = config.statClassesValue?.trim()
      ? config.statClassesValue.trim()
      : publicData && publicData.classCount > 0
      ? String(publicData.classCount)
      : String(config.academicCards.length);

    const establishedValue =
      config.statEstablishedValue?.trim() ||
      config.establishedYear ||
      settings.academicSession;

    const statItems = [
      {
        label: t(
          config.statStudentsLabelEn || 'Active Students',
          config.statStudentsLabelBn || 'অধ্যয়নরত শিক্ষার্থী'
        ),
        value: studentsValue,
        icon: GraduationCap,
        iconBg: 'bg-sky-400/25 text-sky-200 border-sky-300/30',
        cls: 'border-b border-white/15 pb-3 md:border-b-0 md:border-r md:pb-0 md:pr-4',
      },
      {
        label: t(
          config.statTeachersLabelEn || 'Experienced Faculty',
          config.statTeachersLabelBn || 'অভিজ্ঞ শিক্ষকমণ্ডলী'
        ),
        value: teachersValue,
        icon: Users,
        iconBg: 'bg-amber-400/25 text-amber-200 border-amber-300/30',
        cls: 'border-b border-white/15 pb-3 md:border-b-0 md:border-r md:pb-0 md:pr-4',
      },
      {
        label: t(
          config.statClassesLabelEn || 'Classes & Programs',
          config.statClassesLabelBn || 'শ্রেণি ও বিভাগ'
        ),
        value: classesValue,
        icon: BookOpen,
        iconBg: 'bg-emerald-400/25 text-emerald-200 border-emerald-300/30',
        cls: 'md:border-r md:border-white/15 md:pr-4',
      },
      {
        label: t(
          config.statEstablishedLabelEn || 'Established Heritage',
          config.statEstablishedLabelBn || 'প্রতিষ্ঠাকাল'
        ),
        value: establishedValue,
        icon: Building2,
        iconBg: 'bg-rose-400/25 text-rose-200 border-rose-300/30',
        cls: '',
      },
    ];

    return (
      <motion.section
        {...revealUp(0)}
        style={{
          background: `linear-gradient(125deg, ${themeColor} 0%, #1e3a8a 45%, #0f766e 100%)`,
        }}
        className="grid grid-cols-2 gap-4 rounded-2xl border-t-4 border-amber-400 p-5 text-white shadow-md md:grid-cols-4 sm:p-8"
      >
        {statItems.map((item, idx) => {
          const Icon = item.icon;
          return (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={SECTION_VIEWPORT}
              transition={{ duration: 0.44, delay: 0.06 + idx * 0.07, ease: SITE_EASE }}
              className={`flex items-center gap-3 ${item.cls}`}
            >
              <span
                className={`hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${item.iconBg}`}
              >
                <Icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-medium text-blue-100">{item.label}</p>
                <p className="mt-0.5 font-display text-xl sm:text-3xl font-bold tabular-nums text-white">
                  {item.value}
                </p>
              </div>
            </motion.div>
          );
        })}
      </motion.section>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen overflow-x-hidden bg-gradient-to-b from-blue-50/60 via-slate-50 to-indigo-50/40 text-slate-900">
      {previewMode && onExitPreview && (
        <div className="sticky top-0 z-50 flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 sm:px-4">
          <span className="line-clamp-1">
            {t(
              'Live Preview Mode — Visitors browse these separate dynamic pages before login.',
              'লাইভ প্রিভিউ মোড — লগইন করার আগে ভিজিটররা আলাদা আলাদা ডাইনামিক পেজ দেখতে পাবেন।'
            )}
          </span>
          <button
            type="button"
            onClick={onExitPreview}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('Back to Control', 'কন্ট্রোলে ফিরুন')}
          </button>
        </div>
      )}

      {/* Top Royal-Blue Identity & Contact Strip */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: SITE_EASE }}
        style={{
          background: `linear-gradient(110deg, ${themeColor} 0%, #1e3a8a 52%, #0f4c5c 100%)`,
        }}
        className="text-white"
      >
        <div
          className="h-[3px] w-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400"
          aria-hidden="true"
        />
        <div className="mx-auto flex max-w-[1280px] flex-col gap-2.5 px-3 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-white ring-2 ring-amber-300/80 shadow-sm cursor-pointer"
              aria-label={settings.collegeName}
            >
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <svg viewBox="0 0 36 36" className="h-9 w-9 sm:h-10 sm:w-10" aria-hidden="true">
                  <circle cx="18" cy="18" r="17" fill={themeColor} />
                  <path d="M18 8L28 13L18 18L8 13L18 8Z" fill="#FFFFFF" />
                  <path
                    d="M11.5 16.5V22.5C11.5 24.4 14.4 26 18 26C21.6 26 24.5 24.4 24.5 22.5V16.5L18 19.8L11.5 16.5Z"
                    fill="#CBD5E1"
                  />
                </svg>
              )}
            </button>
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[15px] sm:text-xl lg:text-[22px] font-bold leading-snug tracking-tight text-white break-words">
                {settings.collegeName}
              </h1>
              <p className="mt-0.5 text-[11px] sm:text-xs text-blue-100/95 line-clamp-2 sm:line-clamp-1">
                {institutionalCodes || settings.collegeSubtitle}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end lg:shrink-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] sm:text-xs text-blue-50">
              {settings.email && (
                <a
                  href={`mailto:${settings.email}`}
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors break-all"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0 opacity-85" />
                  <span>{settings.email}</span>
                </a>
              )}
              {settings.phone && (
                <a
                  href={`tel:${settings.phone}`}
                  className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-white transition-colors"
                >
                  <Phone className="h-3.5 w-3.5 shrink-0 opacity-85" />
                  <span>{settings.phone}</span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-1 rounded-full border border-white/25 bg-white/10 p-0.5 sm:p-1 shrink-0">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-full px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-white hover:bg-white/15'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`rounded-full px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-white hover:bg-white/15'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* Sticky Navigation Bar with Separate Page Routing */}
      <header ref={headerRef} className="sticky top-0 z-40 border-b border-blue-100 bg-white/95 backdrop-blur-md shadow-xs">
        <div className="mx-auto flex h-14 sm:h-16 max-w-[1280px] items-center justify-between gap-2 px-3 sm:px-6">
          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6 text-[13px] xl:text-sm font-semibold text-slate-800"
            aria-label="Primary Navigation"
          >
            <button
              type="button"
              onClick={() => navigateTo('home')}
              style={activePage === 'home' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
              className={`border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'home' ? 'font-bold' : 'border-transparent hover:text-blue-800'
              }`}
            >
              {t('Home', 'হোম')}
            </button>

            {/* About Us Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenNavDropdown((cur) => (cur === 'about' ? null : 'about'))
                }
                style={activePage === 'about' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
                className={`inline-flex items-center gap-1 border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'about' ? 'font-bold' : 'border-transparent hover:text-blue-800'
                }`}
              >
                <span>{t('About Us', 'আমাদের সম্পর্কে')}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              <AnimatePresence>
                {openNavDropdown === 'about' && (
                  <motion.div
                    key="nav-about"
                    {...dropdownVariants}
                    className="absolute left-0 top-full mt-1 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 origin-top-left"
                  >
                    <button
                      type="button"
                      onClick={() => navigateTo('about', { aboutTab: 'overview' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('At a Glance & Overview', 'প্রতিষ্ঠান পরিচিতি')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('about', { aboutTab: 'history' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('History & Heritage', 'ইতিহাস ও ঐতিহ্য')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('about', { aboutTab: 'mission' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Mission & Vision', 'লক্ষ্য ও উদ্দেশ্য')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('about', { aboutTab: 'leadership' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Chairman & Principal Message', 'চেয়ারম্যান ও অধ্যক্ষের বাণী')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('about', { aboutTab: 'governing' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Governing Body', 'পরিচালনা পর্ষদ')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Academic Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenNavDropdown((cur) => (cur === 'academic' ? null : 'academic'))
                }
                style={activePage === 'academic' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
                className={`inline-flex items-center gap-1 border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'academic' ? 'font-bold' : 'border-transparent hover:text-blue-800'
                }`}
              >
                <span>{t('Academic', 'একাডেমিক')}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              <AnimatePresence>
                {openNavDropdown === 'academic' && (
                  <motion.div
                    key="nav-academic"
                    {...dropdownVariants}
                    className="absolute left-0 top-full mt-1 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 origin-top-left"
                  >
                    <button
                      type="button"
                      onClick={() => navigateTo('academic', { academicTab: 'divisions' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Academic Divisions', 'একাডেমিক বিভাগসমূহ')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('academic', { academicTab: 'faculty' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Faculty & Teachers', 'শিক্ষকমণ্ডলী')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('academic', { academicTab: 'exams' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Exam Schedule & Routine', 'পরীক্ষার রুটিন ও সময়সূচি')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('academic', { academicTab: 'downloads' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Syllabus & Academic Calendar', 'সিলেবাস ও ক্যালেন্ডার')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('dress-code')}
              style={activePage === 'dress-code' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
              className={`border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'dress-code' ? 'font-bold' : 'border-transparent hover:text-blue-800'
              }`}
            >
              {t('Dress Code', 'কলেজের পোশাকবিধি')}
            </button>

            {/* Gallery Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenNavDropdown((cur) => (cur === 'gallery' ? null : 'gallery'))
                }
                style={activePage === 'gallery' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
                className={`inline-flex items-center gap-1 border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'gallery' ? 'font-bold' : 'border-transparent hover:text-blue-800'
                }`}
              >
                <span>{t('Gallery', 'গ্যালারি')}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              <AnimatePresence>
                {openNavDropdown === 'gallery' && (
                  <motion.div
                    key="nav-gallery"
                    {...dropdownVariants}
                    className="absolute left-0 top-full mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 origin-top-left"
                  >
                    <button
                      type="button"
                      onClick={() => navigateTo('gallery', { mediaTab: 'photos' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Photo Gallery', 'ফটো গ্যালারি')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('gallery', { mediaTab: 'videos' })}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Video Gallery', 'ভিডিও গ্যালারি')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Admission Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() =>
                  setOpenNavDropdown((cur) => (cur === 'admission' ? null : 'admission'))
                }
                style={activePage === 'admission' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
                className={`inline-flex items-center gap-1 border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'admission' ? 'font-bold' : 'border-transparent hover:text-blue-800'
                }`}
              >
                <span>{t('Admission Notice', 'এডমিশন নোটিশ')}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>
              <AnimatePresence>
                {openNavDropdown === 'admission' && (
                  <motion.div
                    key="nav-admission"
                    {...dropdownVariants}
                    className="absolute left-0 top-full mt-1 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 origin-top-left"
                  >
                    <button
                      type="button"
                      onClick={() => navigateTo('admission')}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Admission Notice & Apply', 'ভর্তি বিজ্ঞপ্তি ও অনলাইন আবেদন')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenNavDropdown(null);
                        setAdmissionModalOpen(true);
                      }}
                      className="block w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-800 cursor-pointer transition-colors"
                    >
                      {t('Quick Circular Popup', 'ভর্তি বিজ্ঞপ্তি পপআপ')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('contact')}
              style={activePage === 'contact' ? { color: themeColor, borderBottomColor: themeColor } : undefined}
              className={`border-b-2 py-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activePage === 'contact' ? 'font-bold' : 'border-transparent hover:text-blue-800'
              }`}
            >
              {t('Contact', 'যোগাযোগ')}
            </button>
          </nav>

          {/* Mobile Menu Button */}
          <div className="flex items-center gap-2 lg:hidden min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
            </button>
            <span className="truncate text-xs sm:text-sm font-bold text-slate-800">
              {t(pageMeta[activePage].en, pageMeta[activePage].bn)}
            </span>
          </div>

          {/* Right Primary Admission CTA + 4-Role Login Dropdown */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('admission')}
              className="inline-flex min-h-[36px] sm:min-h-[38px] items-center justify-center rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 px-3 sm:px-4.5 py-1.5 sm:py-2 text-[11px] sm:text-[13px] font-bold text-slate-950 shadow-sm transition-all hover:brightness-95 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(config.admissionButtonLabelEn, config.admissionButtonLabelBn)}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setOpenNavDropdown(null);
                  setLoginDropdownOpen((v) => !v);
                }}
                aria-expanded={loginDropdownOpen}
                aria-haspopup="menu"
                style={{ backgroundColor: themeColor }}
                className="inline-flex min-h-[36px] sm:min-h-[38px] items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-[13px] font-bold text-white shadow-xs transition-opacity hover:opacity-92 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t('Login', 'লগইন')}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    loginDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <AnimatePresence>
                {loginDropdownOpen && (
                  <motion.div
                    key="login-menu"
                    {...dropdownVariants}
                    role="menu"
                    className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50 origin-top-right"
                  >
                    <div className="border-b border-slate-100 px-3 py-2 text-[11px] font-bold text-slate-500">
                      {t('Select Portal to Sign In', 'লগইন পোর্টাল নির্বাচন করুন')}
                    </div>
                    <div className="mt-1 space-y-0.5">
                      {loginMenuItems.map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.context}
                            type="button"
                            role="menuitem"
                            onClick={() => handleLoginChoice(item.role, item.context)}
                            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-blue-50/80 cursor-pointer"
                          >
                            <span
                              style={{ backgroundColor: `${themeColor}14`, color: themeColor }}
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-bold text-slate-900">
                                {t(item.labelEn, item.labelBn)}
                              </span>
                              <span className="block truncate text-[11px] text-slate-500">
                                {t(item.subEn, item.subBn)}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {/* Mobile Quick Page Strip for instant 1-tap switching */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-slate-100 bg-slate-50/90 px-3 py-2 lg:hidden">
          {quickNavChips.map((chip) => {
            const isActive = activePage === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => navigateTo(chip.id)}
                style={isActive ? { backgroundColor: themeColor } : undefined}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t(chip.en, chip.bn)}
              </button>
            );
          })}
        </div>

        {/* Mobile Expandable Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              key="mobile-drawer"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: SITE_EASE }}
              className="overflow-hidden border-t border-slate-200 bg-white lg:hidden"
            >
              <div className="grid grid-cols-2 gap-2 px-4 py-3">
                {quickNavChips.map((chip) => {
                  const isActive = activePage === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => navigateTo(chip.id)}
                      style={isActive ? { backgroundColor: `${themeColor}14`, color: themeColor } : undefined}
                      className={`rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        isActive ? 'border border-blue-200' : 'bg-slate-50 text-slate-700'
                      }`}
                    >
                      {t(chip.en, chip.bn)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => navigateTo('about', { aboutTab: 'leadership' })}
                  className="rounded-lg bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-700"
                >
                  {t('Messages', 'চেয়ারম্যান ও অধ্যক্ষ')}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <AnimatePresence mode="wait">
        <motion.div key={activePage} {...pageTransitionVariants}>
      {/* ==================== PAGE 1: HOME ==================== */}
      {activePage === 'home' && (
        <>
          {/* Responsive Mobile-Fitted Hero Campus Banner Carousel */}
          <section id="hero-section" className="relative w-full overflow-hidden bg-slate-950">
            <div className="relative w-full aspect-[16/9] sm:aspect-[21/9] lg:h-[480px] lg:aspect-auto min-h-[190px] max-h-[520px] overflow-hidden">
              <AnimatePresence mode="sync">
                <motion.div
                  key={activeSlide?.id ?? 'default-hero'}
                  initial={{ opacity: 0, scale: 1.035 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.72, ease: SITE_EASE }}
                  className="absolute inset-0 h-full w-full"
                >
                  {activeSlide?.imageUrl ? (
                    <>
                      {/* Soft ambient backdrop so wide/tall images never show awkward bars on mobile */}
                      <img
                        src={activeSlide.imageUrl}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-xl md:hidden"
                      />
                      <img
                        src={activeSlide.imageUrl}
                        alt={t(activeSlide.titleEn, activeSlide.titleBn)}
                        referrerPolicy="no-referrer"
                        className="relative z-10 h-full w-full object-contain md:object-cover object-center"
                      />
                    </>
                  ) : (
                    <div
                      className="relative flex h-full w-full items-center justify-center overflow-hidden"
                      style={{
                        background: `linear-gradient(125deg, ${themeColor} 0%, #1e3a8a 45%, #0f172a 100%)`,
                      }}
                    >
                      <svg
                        viewBox="0 0 1200 440"
                        className="absolute inset-0 h-full w-full opacity-20"
                        preserveAspectRatio="xMidYMid slice"
                        aria-hidden="true"
                      >
                        <path
                          d="M0 360 H1200 V440 H0 Z M120 360 V190 H360 V360 M420 360 V130 L600 75 L780 130 V360 M840 360 V190 H1080 V360"
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth="3"
                        />
                        <rect x="470" y="180" width="50" height="70" fill="#ffffff" fillOpacity="0.2" />
                        <rect x="575" y="180" width="50" height="70" fill="#ffffff" fillOpacity="0.2" />
                        <rect x="680" y="180" width="50" height="70" fill="#ffffff" fillOpacity="0.2" />
                      </svg>
                      <motion.div
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.55, delay: 0.12, ease: SITE_EASE }}
                        className="relative z-10 mx-auto max-w-3xl px-4 text-center text-white"
                      >
                        <p className="text-[11px] sm:text-sm font-semibold tracking-wider text-blue-200 uppercase">
                          {settings.academicSession
                            ? `${t('Session', 'শিক্ষাবর্ষ')} ${settings.academicSession}`
                            : settings.collegeSubtitle}
                        </p>
                        <h2 className="mt-1.5 font-display text-lg sm:text-4xl lg:text-[44px] font-bold leading-tight text-balance">
                          {activeSlide
                            ? t(activeSlide.titleEn, activeSlide.titleBn)
                            : settings.collegeName}
                        </h2>
                        <p className="mt-2 hidden sm:block text-sm sm:text-base text-blue-100/90 max-w-xl mx-auto">
                          {settings.collegeSubtitle}
                        </p>
                      </motion.div>
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>

              <div
                className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-t from-black/45 via-transparent to-black/10"
                aria-hidden="true"
              />

              {/* Bottom-Left Floating Tagline Pill */}
              <AnimatePresence mode="wait">
                {activeSlide &&
                  (t(activeSlide.badgeEn, activeSlide.badgeBn) ||
                    t(activeSlide.titleEn, activeSlide.titleBn)) && (
                    <motion.div
                      key={`hero-pill-${safeSlideIdx}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.34, ease: SITE_EASE }}
                      className="absolute bottom-3 left-3 sm:bottom-8 sm:left-10 lg:left-20 z-20 max-w-[78vw]"
                    >
                      <div
                        style={{ color: themeColor }}
                        className="inline-flex items-center rounded-full bg-white/95 px-3 py-1 sm:px-5 sm:py-2 text-[10px] sm:text-sm font-bold shadow-md backdrop-blur-xs truncate max-w-full"
                      >
                        {t(activeSlide.badgeEn, activeSlide.badgeBn) ||
                          t(activeSlide.titleEn, activeSlide.titleBn)}
                      </div>
                    </motion.div>
                  )}
              </AnimatePresence>

              {slides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)
                    }
                    className="absolute top-1/2 left-2 sm:left-3 z-20 -translate-y-1/2 flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-black/40 text-white transition-colors hover:bg-black/65 cursor-pointer"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="h-4 w-4 sm:h-5 sm:w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                    className="absolute top-1/2 right-2 sm:right-3 z-20 -translate-y-1/2 flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-black/40 text-white transition-colors hover:bg-black/65 cursor-pointer"
                    aria-label="Next slide"
                  >
                    <ChevronRight className="h-4 w-4 sm:h-5 sm:w-5" />
                  </button>
                  <div className="absolute bottom-2 sm:bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 sm:gap-2 z-20">
                    {slides.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setSlideIdx(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className={`h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full transition-all cursor-pointer ${
                          idx === safeSlideIdx
                            ? 'bg-slate-950 ring-2 ring-white'
                            : 'bg-white/70 hover:bg-white'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </section>

          {renderNoticeTicker()}

          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10 lg:py-12 space-y-8 sm:space-y-11">
            {/* Home Split: Overview Summary + Live Notice Board */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
              <motion.section
                {...revealUp(0)}
                className="lg:col-span-7 xl:col-span-8 overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm"
              >
                <div
                  className="h-1.5 w-full bg-gradient-to-r from-blue-700 via-indigo-600 to-teal-500"
                  aria-hidden="true"
                />
                <div className="p-5 sm:p-8">
                  <h2
                    style={{ color: themeColor }}
                    className="font-display text-xl sm:text-3xl font-bold tracking-tight"
                  >
                    {t(config.aboutTitleEn, config.aboutTitleBn)}
                  </h2>

                  {config.aboutImageUrl && (
                    <div className="mt-4 aspect-[16/10] sm:aspect-[16/9] max-h-72 w-full overflow-hidden rounded-xl border border-blue-100 bg-slate-100 shadow-xs">
                      <img
                        src={config.aboutImageUrl}
                        alt={t(config.aboutTitleEn, config.aboutTitleBn)}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                      />
                    </div>
                  )}

                  <p className="mt-4 text-sm sm:text-[15px] leading-relaxed text-slate-700 line-clamp-5 whitespace-pre-line">
                    {t(config.aboutBodyEn, config.aboutBodyBn)}
                  </p>

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100/80 bg-gradient-to-r from-blue-50/70 to-teal-50/60 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600">
                      {config.establishedYear && (
                        <span className="tabular-nums">
                          {t('Est.', 'স্থাপিত')}:{' '}
                          <strong className="text-indigo-900">{config.establishedYear}</strong>
                        </span>
                      )}
                      {settings.eiinCode && (
                        <span className="tabular-nums">
                          {t('EIIN', 'ইআইআইএন')}:{' '}
                          <strong className="text-teal-900">{settings.eiinCode}</strong>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateTo('about', { aboutTab: 'overview' })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-indigo-800 cursor-pointer"
                    >
                      <span>{t('Read Full History & Mission', 'বিস্তারিত পরিচিতি ও ইতিহাস দেখুন')}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </motion.section>

              <div className="lg:col-span-5 xl:col-span-4">{renderNoticeBoardCard()}</div>
            </div>

            {renderStatsStrip()}

            {renderLeadershipSplit()}

            {/* Explore Separate Portal Pages */}
            <motion.section
              {...revealUp(0)}
              className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm"
            >
              <div
                className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-emerald-500 to-rose-500"
                aria-hidden="true"
              />
              <div className="p-5 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h2
                      style={{ color: themeColor }}
                      className="font-display text-xl sm:text-2xl font-bold tracking-tight"
                    >
                      {t('Explore Campus Sections', 'ক্যাম্পাস সেকশনসমূহ দেখুন')}
                    </h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
                      {t(
                        'Open dedicated pages for Academic info, Dress Code, Gallery, Admission & Contact.',
                        'একাডেমিক তথ্য, পোশাকবিধি, গ্যালারি, এডমিশন নোটিশ ও যোগাযোগের জন্য আলাদা পেজে যান।'
                      )}
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    {
                      page: 'about' as ActivePage,
                      icon: Building2,
                      titleEn: 'About Institution',
                      titleBn: 'আমাদের সম্পর্কে',
                      descEn: 'Overview, history, mission, leadership & governing body.',
                      descBn: 'প্রতিষ্ঠানের ইতিহাস, লক্ষ্য, বাণী ও পরিচালনা পর্ষদ।',
                      cardCls: 'border-blue-200/80 bg-gradient-to-br from-blue-50/70 to-indigo-50/40 hover:border-blue-400',
                      iconCls: 'bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-xs',
                      titleHover: 'group-hover:text-blue-800',
                    },
                    {
                      page: 'academic' as ActivePage,
                      icon: BookOpen,
                      titleEn: 'Academic Portal',
                      titleBn: 'একাডেমিক ও রুটিন',
                      descEn: 'Divisions, live teachers directory, exam routine & syllabus.',
                      descBn: 'বিভাগ, শিক্ষকমণ্ডলী, পরীক্ষার রুটিন ও সিলেবাস।',
                      cardCls: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 hover:border-emerald-400',
                      iconCls: 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-xs',
                      titleHover: 'group-hover:text-emerald-800',
                    },
                    {
                      page: 'dress-code' as ActivePage,
                      icon: Shirt,
                      titleEn: 'College Dress Code',
                      titleBn: 'কলেজের পোশাকবিধি',
                      descEn: 'Official uniform guidelines & ID card requirements.',
                      descBn: 'শিক্ষার্থীদের নির্ধারিত ইউনিফর্ম ও আইডি কার্ড নির্দেশনা।',
                      cardCls: 'border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 to-violet-50/40 hover:border-indigo-400',
                      iconCls: 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs',
                      titleHover: 'group-hover:text-indigo-800',
                    },
                    {
                      page: 'gallery' as ActivePage,
                      icon: ImageIcon,
                      titleEn: 'Photo & Video Gallery',
                      titleBn: 'ফটো ও ভিডিও গ্যালারি',
                      descEn: 'Campus events, celebrations & official videos.',
                      descBn: 'ক্যাম্পাস অনুষ্ঠান, স্থিরচিত্র ও ভিডিও হাইলাইটস।',
                      cardCls: 'border-rose-200/80 bg-gradient-to-br from-rose-50/70 to-pink-50/40 hover:border-rose-400',
                      iconCls: 'bg-gradient-to-br from-rose-600 to-pink-600 text-white shadow-xs',
                      titleHover: 'group-hover:text-rose-800',
                    },
                    {
                      page: 'admission' as ActivePage,
                      icon: Megaphone,
                      titleEn: 'Admission Notice',
                      titleBn: 'এডমিশন নোটিশ ও আবেদন',
                      descEn: 'Admission circular, eligible classes & online inquiry form.',
                      descBn: 'ভর্তি বিজ্ঞপ্তি, নির্ধারিত শ্রেণি ও অনলাইন আবেদন ফরম।',
                      cardCls: 'border-amber-200/80 bg-gradient-to-br from-amber-50/75 to-orange-50/40 hover:border-amber-400',
                      iconCls: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-xs',
                      titleHover: 'group-hover:text-amber-800',
                    },
                    {
                      page: 'contact' as ActivePage,
                      icon: MapPin,
                      titleEn: 'Contact & Helpdesk',
                      titleBn: 'যোগাযোগ ও পোর্টাল',
                      descEn: 'Campus address, office hours, phone & quick portal logins.',
                      descBn: 'ঠিকানা, অফিস সময়, হেল্পলাইন ও পোর্টাল লগইন।',
                      cardCls: 'border-sky-200/80 bg-gradient-to-br from-sky-50/75 to-cyan-50/40 hover:border-sky-400',
                      iconCls: 'bg-gradient-to-br from-sky-600 to-cyan-600 text-white shadow-xs',
                      titleHover: 'group-hover:text-sky-800',
                    },
                  ].map((card, idx) => {
                    const Icon = card.icon;
                    return (
                      <motion.button
                        key={card.page}
                        type="button"
                        {...revealUp(idx * 0.055, 14)}
                        whileHover={{ y: -3 }}
                        whileTap={{ scale: 0.99 }}
                        onClick={() => navigateTo(card.page)}
                        className={`group flex items-start gap-3.5 rounded-xl border p-4 text-left transition-all hover:shadow-md cursor-pointer ${card.cardCls}`}
                      >
                        <span
                          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105 ${card.iconCls}`}
                        >
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className={`font-display text-sm sm:text-base font-bold text-slate-900 ${card.titleHover}`}>
                              {t(card.titleEn, card.titleBn)}
                            </span>
                            <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-700" />
                          </span>
                          <span className="mt-1 block text-xs leading-relaxed text-slate-600">
                            {t(card.descEn, card.descBn)}
                          </span>
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </motion.section>
          </main>
        </>
      )}

      {/* ==================== PAGE 2: ABOUT US ==================== */}
      {activePage === 'about' && (
        <>
          {renderPageBanner('about')}
          {renderNoticeTicker()}
          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10 space-y-8">
            <motion.section
              {...revealUp(0)}
              className="overflow-hidden rounded-2xl border border-indigo-100 bg-white shadow-sm"
            >
              <div className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-500" aria-hidden="true" />
              <div className="p-5 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <h3 style={{ color: themeColor }} className="font-display text-xl sm:text-2xl font-bold">
                  {t(config.aboutTitleEn, config.aboutTitleBn)}
                </h3>
                <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      { id: 'overview', en: 'Overview', bn: 'পরিচিতি' },
                      { id: 'history', en: 'History', bn: 'ইতিহাস' },
                      { id: 'mission', en: 'Mission & Vision', bn: 'লক্ষ্য ও উদ্দেশ্য' },
                      { id: 'leadership', en: 'Messages', bn: 'বাণী' },
                      { id: 'governing', en: 'Governing Body', bn: 'পরিচালনা পর্ষদ' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setAboutTab(item.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        aboutTab === item.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t(item.en, item.bn)}
                    </button>
                  ))}
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={aboutTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: SITE_EASE }}
                >
                  {(aboutTab === 'overview' || aboutTab === 'history' || aboutTab === 'mission') && (
                    <div className="mt-6 space-y-5">
                      {config.aboutImageUrl && aboutTab === 'overview' && (
                        <div className="aspect-[16/10] sm:aspect-[16/8] max-h-80 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                          <img
                            src={config.aboutImageUrl}
                            alt={t(config.aboutTitleEn, config.aboutTitleBn)}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover object-center"
                          />
                        </div>
                      )}
                      <div className="text-sm sm:text-[15px] leading-relaxed text-slate-700 whitespace-pre-line">
                        {aboutTab === 'overview' && t(config.aboutBodyEn, config.aboutBodyBn)}
                        {aboutTab === 'history' &&
                          t(
                            config.historyEn || config.aboutBodyEn,
                            config.historyBn || config.aboutBodyBn
                          )}
                        {aboutTab === 'mission' &&
                          t(
                            config.missionEn || config.aboutBodyEn,
                            config.missionBn || config.aboutBodyBn
                          )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
                        {config.establishedYear && (
                          <span className="tabular-nums">
                            {t('Established', 'স্থাপিত')}:{' '}
                            <strong className="text-slate-800">{config.establishedYear}</strong>
                          </span>
                        )}
                        {settings.academicSession && (
                          <span className="tabular-nums">
                            {t('Session', 'শিক্ষাবর্ষ')}:{' '}
                            <strong className="text-slate-800">{settings.academicSession}</strong>
                          </span>
                        )}
                        {settings.eiinCode && (
                          <span className="tabular-nums">
                            {t('EIIN', 'ইআইআইএন')}:{' '}
                            <strong className="text-slate-800">{settings.eiinCode}</strong>
                          </span>
                        )}
                        {settings.address && <span>{settings.address}</span>}
                      </div>
                    </div>
                  )}

                  {aboutTab === 'leadership' && <div className="mt-6">{renderLeadershipSplit()}</div>}

                  {aboutTab === 'governing' && (
                    <div className="mt-6">
                      {config.governingBody && config.governingBody.length > 0 ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                          {config.governingBody.map((member, idx) => (
                            <motion.div
                              key={member.id}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.34,
                                delay: Math.min(idx * 0.04, 0.28),
                                ease: SITE_EASE,
                              }}
                              whileHover={{ y: -2 }}
                              className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:border-blue-200 hover:bg-white hover:shadow-xs"
                            >
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-slate-200 bg-white text-slate-400">
                                {member.photoUrl ? (
                                  <img
                                    src={member.photoUrl}
                                    alt={t(member.nameEn, member.nameBn)}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover object-top"
                                  />
                                ) : (
                                  <UserCheck className="h-5 w-5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-slate-900">
                                  {t(member.nameEn, member.nameBn)}
                                </p>
                                <p className="truncate text-xs font-medium text-slate-500">
                                  {t(member.roleEn, member.roleBn)}
                                </p>
                              </div>
                            </motion.div>
                          ))}
                        </div>
                      ) : (
                        <p className="py-8 text-center text-xs text-slate-500">
                          {t('Governing body members can be added from Admin Website Control.', 'অ্যাডমিন প্যানেল থেকে পরিচালনা পর্ষদের সদস্য যুক্ত করা যাবে।')}
                        </p>
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
              </div>
            </motion.section>

            {renderStatsStrip()}
          </main>
        </>
      )}

      {/* ==================== PAGE 3: ACADEMIC ==================== */}
      {activePage === 'academic' && (
        <>
          {renderPageBanner('academic')}
          {renderNoticeTicker()}
          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10 space-y-8">
            <motion.section
              {...revealUp(0)}
              className="overflow-hidden rounded-2xl border border-teal-100 bg-white shadow-sm"
            >
              <div className="h-1.5 w-full bg-gradient-to-r from-teal-600 via-sky-500 to-indigo-600" aria-hidden="true" />
              <div className="p-5 sm:p-8">
              <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 md:flex-row md:items-center md:justify-between">
                <div>
                  <h3 style={{ color: themeColor }} className="font-display text-xl sm:text-2xl font-bold">
                    {t('Academic Information & Resources', 'একাডেমিক তথ্য ও রিসোর্স')}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    {t(
                      'Select a category below to view divisions, teachers, exam routine, or syllabus.',
                      'বিভাগসমূহ, শিক্ষকমণ্ডলী, পরীক্ষার রুটিন বা সিলেবাস দেখতে নিচের ট্যাব নির্বাচন করুন।'
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      { id: 'divisions', en: 'Divisions', bn: 'বিভাগ' },
                      { id: 'faculty', en: 'Faculty', bn: 'শিক্ষকমণ্ডলী' },
                      { id: 'exams', en: 'Exam Routine', bn: 'পরীক্ষার রুটিন' },
                      { id: 'downloads', en: 'Syllabus & Calendar', bn: 'সিলেবাস ও ক্যালেন্ডার' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setAcademicTab(tab.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        academicTab === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t(tab.en, tab.bn)}
                    </button>
                  ))}
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={academicTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: SITE_EASE }}
                >
                  {academicTab === 'divisions' && (
                    <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
                      {config.academicCards.map((card, idx) => {
                        const divPalettes = [
                          {
                            card: 'border-blue-200/80 bg-gradient-to-br from-blue-50/80 via-white to-sky-50/60 hover:border-blue-400',
                            icon: 'bg-gradient-to-br from-blue-600 to-cyan-600 text-white shadow-xs',
                            title: 'text-blue-950',
                          },
                          {
                            card: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/60 hover:border-emerald-400',
                            icon: 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-xs',
                            title: 'text-emerald-950',
                          },
                          {
                            card: 'border-amber-200/80 bg-gradient-to-br from-amber-50/80 via-white to-rose-50/50 hover:border-amber-400',
                            icon: 'bg-gradient-to-br from-amber-500 to-rose-500 text-white shadow-xs',
                            title: 'text-amber-950',
                          },
                        ];
                        const pal = divPalettes[idx % divPalettes.length];
                        return (
                          <motion.div
                            key={card.id}
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.36,
                              delay: Math.min(idx * 0.06, 0.3),
                              ease: SITE_EASE,
                            }}
                            whileHover={{ y: -3 }}
                            className={`rounded-xl border p-5 transition-all hover:shadow-md ${pal.card}`}
                          >
                            <div
                              className={`flex h-11 w-11 items-center justify-center rounded-xl ${pal.icon}`}
                            >
                              <BookOpen className="h-5 w-5" />
                            </div>
                            <h4 className={`mt-3.5 font-display text-lg font-bold ${pal.title}`}>
                              {t(card.titleEn, card.titleBn)}
                            </h4>
                            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                              {t(card.descriptionEn, card.descriptionBn)}
                            </p>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}

                  {academicTab === 'faculty' && (
                    <div className="mt-6 space-y-4">
                      {facultyDepts.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setFacultyDeptFilter('ALL')}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              facultyDeptFilter === 'ALL'
                                ? 'border-blue-700 bg-blue-50 text-blue-800'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            {t('All Departments', 'সকল বিভাগ')} ({facultyList.length})
                          </button>
                          {facultyDepts.map((dept) => (
                            <button
                              key={dept}
                              type="button"
                              onClick={() => setFacultyDeptFilter(dept)}
                              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                                facultyDeptFilter === dept
                                  ? 'border-blue-700 bg-blue-50 text-blue-800'
                                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {dept}
                            </button>
                          ))}
                        </div>
                      )}

                      {filteredFaculty.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
                          {t(
                            'Active teachers added in the system will appear here automatically.',
                            'সিস্টেমে যুক্ত সক্রিয় শিক্ষকদের তালিকা এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।'
                          )}
                        </div>
                      ) : (
                        <motion.div
                          key={facultyDeptFilter}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.24, ease: SITE_EASE }}
                          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                        >
                          {filteredFaculty.map((teacher, idx) => (
                            <motion.div
                              key={teacher.id}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.32,
                                delay: Math.min(idx * 0.035, 0.28),
                                ease: SITE_EASE,
                              }}
                              whileHover={{ y: -2 }}
                              className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition-colors hover:border-blue-200 hover:bg-white hover:shadow-xs"
                            >
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-500 font-bold">
                                {teacher.photoUrl ? (
                                  <img
                                    src={teacher.photoUrl}
                                    alt={teacher.name}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover object-top"
                                  />
                                ) : (
                                  teacher.name.slice(0, 2).toUpperCase()
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-bold text-slate-900">
                                  {teacher.name}
                                </p>
                                <p className="truncate text-xs font-semibold text-blue-800">
                                  {teacher.designation}
                                </p>
                                <p className="truncate text-[11px] text-slate-500">
                                  {[teacher.department, teacher.subject].filter(Boolean).join(' · ')}
                                </p>
                              </div>
                            </motion.div>
                          ))}
                        </motion.div>
                      )}
                    </div>
                  )}

                  {academicTab === 'exams' && (
                    <div className="mt-6 space-y-5">
                      {!publicData?.exams || publicData.exams.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
                          {t(
                            'Published examination schedules will appear here dynamically.',
                            'পরীক্ষার সময়সূচি তৈরি করলে তা এখানে স্বয়ংক্রিয়ভাবে প্রদর্শিত হবে।'
                          )}
                        </div>
                      ) : (
                        publicData.exams.map((ex, idx) => (
                          <motion.div
                            key={ex.id}
                            initial={{ opacity: 0, y: 12 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.34,
                              delay: Math.min(idx * 0.05, 0.25),
                              ease: SITE_EASE,
                            }}
                            className="overflow-hidden rounded-xl border border-slate-200"
                          >
                            <div className="flex items-center justify-between bg-slate-50 px-4 py-3 border-b border-slate-200">
                              <h4 className="font-display text-sm font-bold text-slate-900">
                                {ex.name}
                              </h4>
                              <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
                                {ex.academicYear}
                              </span>
                            </div>
                            {ex.subjects.length === 0 ? (
                              <p className="px-4 py-4 text-xs text-slate-500">
                                {t('Subject schedule pending.', 'বিষয়ভিত্তিক রুটিন এখনও যুক্ত হয়নি।')}
                              </p>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead className="bg-white text-slate-500 border-b border-slate-100">
                                    <tr>
                                      <th className="px-4 py-2.5 font-semibold">{t('Subject', 'বিষয়')}</th>
                                      <th className="px-4 py-2.5 font-semibold">{t('Date', 'তারিখ')}</th>
                                      <th className="px-4 py-2.5 font-semibold">{t('Time', 'সময়')}</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {ex.subjects.map((sub) => (
                                      <tr key={sub.id}>
                                        <td className="px-4 py-2.5 font-semibold text-slate-800">
                                          {sub.subjectName}
                                        </td>
                                        <td className="px-4 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                          {sub.examDate}
                                        </td>
                                        <td className="px-4 py-2.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                          {sub.startTime} – {sub.endTime}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </motion.div>
                        ))
                      )}
                    </div>
                  )}

                  {academicTab === 'downloads' && (
                    <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
                      {(config.downloads ?? []).map((dl, idx) => (
                        <motion.div
                          key={dl.id}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.34,
                            delay: Math.min(idx * 0.05, 0.28),
                            ease: SITE_EASE,
                          }}
                          whileHover={{ y: -2 }}
                          className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/50 p-5 transition-colors hover:border-blue-200 hover:bg-white hover:shadow-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold text-slate-500">{dl.category}</p>
                            <h4 className="mt-0.5 font-display text-base font-bold text-slate-900">
                              {t(dl.titleEn, dl.titleBn)}
                            </h4>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              {t(dl.descriptionEn, dl.descriptionBn)}
                            </p>
                          </div>
                          {safeExternalUrl(dl.fileUrl) ? (
                            <a
                              href={safeExternalUrl(dl.fileUrl)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ backgroundColor: themeColor }}
                              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-white hover:opacity-90"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {t('Open', 'দেখুন')}
                            </a>
                          ) : (
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-500">
                              <FileText className="h-3.5 w-3.5" />
                              {t('Office Copy', 'অফিস কপি')}
                            </span>
                          )}
                        </motion.div>
                      ))}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
              </div>
            </motion.section>
          </main>
        </>
      )}

      {/* ==================== PAGE 4: DRESS CODE ==================== */}
      {activePage === 'dress-code' && (
        <>
          {renderPageBanner('dress-code')}
          {renderNoticeTicker()}
          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10">
            <motion.section
              {...revealUp(0)}
              className="overflow-hidden rounded-2xl border border-blue-100 bg-white shadow-sm"
            >
              <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500" aria-hidden="true" />
              <div className="p-5 sm:p-8">
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white shadow-xs">
                  <Shirt className="h-5 w-5" />
                </span>
                <div>
                  <h3 style={{ color: themeColor }} className="font-display text-xl sm:text-2xl font-bold">
                    {t(config.dressCodeTitleEn, config.dressCodeTitleBn)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {settings.collegeName} · {t('Discipline & Campus Identity', 'শৃঙ্খলা ও ক্যাম্পাস আচরণবিধি')}
                  </p>
                </div>
              </div>

              <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50/60 p-5 sm:p-7">
                <p className="whitespace-pre-line text-sm sm:text-base leading-relaxed text-slate-800">
                  {t(config.dressCodeBodyEn, config.dressCodeBodyBn)}
                </p>
              </div>

              <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <motion.div
                  {...revealUp(0.06, 12)}
                  className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/80 to-sky-50/60 p-4"
                >
                  <p className="text-xs font-bold text-indigo-950">
                    {t('Student Identity Card Policy', 'শিক্ষার্থী আইডি কার্ড নির্দেশনা')}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-indigo-900/85">
                    {t(
                      'Student ID card must be worn visibly on campus at all times during classes and examinations.',
                      'ক্যাম্পাসে অবস্থানকালে এবং পরীক্ষায় অংশগ্রহণের সময় প্রতিটি শিক্ষার্থীর সাথে নির্ধারিত আইডি কার্ড থাকা বাধ্যতামূলক।'
                    )}
                  </p>
                </motion.div>
                <motion.div
                  {...revealUp(0.12, 12)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                >
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {t('Need Admission or Academic Info?', 'ভর্তি বা একাডেমিক তথ্য প্রয়োজন?')}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t('Check academic calendar or contact campus office.', 'একাডেমিক ক্যালেন্ডার দেখুন বা অফিসে যোগাযোগ করুন।')}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => navigateTo('academic')}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {t('Academic', 'একাডেমিক')}
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateTo('admission')}
                      style={{ backgroundColor: themeColor }}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t('Admission', 'ভর্তি')}
                    </button>
                  </div>
                </motion.div>
              </div>
              </div>
            </motion.section>
          </main>
        </>
      )}

      {/* ==================== PAGE 5: GALLERY ==================== */}
      {activePage === 'gallery' && (
        <>
          {renderPageBanner('gallery')}
          {renderNoticeTicker()}
          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10">
            <motion.section
              {...revealUp(0)}
              className="overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-sm"
            >
              <div className="h-1.5 w-full bg-gradient-to-r from-indigo-600 via-purple-600 to-rose-500" aria-hidden="true" />
              <div className="p-5 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-indigo-950">
                    {t('Campus Photo & Video Gallery', 'ফটো ও ভিডিও গ্যালারি')}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-slate-600">
                    {t(
                      'Tap any photo to open full-screen view or play campus videos.',
                      'বড় করে দেখতে যেকোনো ছবিতে ক্লিক করুন অথবা ক্যাম্পাস ভিডিও দেখুন।'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    onClick={() => setMediaTab('photos')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      mediaTab === 'photos'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    {t('Photos', 'ফটো গ্যালারি')} ({config.gallery.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaTab('videos')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      mediaTab === 'videos'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Video className="h-3.5 w-3.5" />
                    {t('Videos', 'ভিডিও গ্যালারি')} ({config.videos?.length ?? 0})
                  </button>
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={mediaTab}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: SITE_EASE }}
                >
                  {mediaTab === 'photos' && (
                    config.gallery.length === 0 ? (
                      <div className="mt-6 rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
                        <ImageIcon className="mx-auto h-9 w-9 text-slate-300" />
                        <p className="mt-2 text-sm font-semibold text-slate-700">
                          {t('No gallery photos uploaded yet', 'গ্যালারিতে এখনও কোনো ছবি যোগ করা হয়নি')}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {config.gallery.map((item, idx) => (
                          <motion.button
                            key={item.id}
                            type="button"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.36,
                              delay: Math.min(idx * 0.04, 0.28),
                              ease: SITE_EASE,
                            }}
                            whileHover={{ y: -3 }}
                            whileTap={{ scale: 0.99 }}
                            onClick={() => setLightboxIdx(idx)}
                            className="group overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-xs cursor-pointer"
                          >
                            <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                              <img
                                src={item.imageUrl}
                                alt={t(item.captionEn, item.captionBn)}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                              />
                            </div>
                            {(item.captionEn || item.captionBn) && (
                              <div className="px-4 py-3">
                                <p className="truncate text-sm font-semibold text-slate-800">
                                  {t(item.captionEn, item.captionBn)}
                                </p>
                              </div>
                            )}
                          </motion.button>
                        ))}
                      </div>
                    )
                  )}

                  {mediaTab === 'videos' && (
                    (!config.videos || config.videos.length === 0) ? (
                      <div className="mt-6 rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center">
                        <PlayCircle className="mx-auto h-9 w-9 text-slate-300" />
                        <p className="mt-2 text-sm font-semibold text-slate-700">
                          {t('No campus videos added yet', 'এখনও কোনো ভিডিও যোগ করা হয়নি')}
                        </p>
                      </div>
                    ) : (
                      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {config.videos.map((vid, idx) => {
                          const ytId = extractYoutubeId(vid.videoUrl);
                          return (
                            <motion.button
                              key={vid.id}
                              type="button"
                              initial={{ opacity: 0, y: 14 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{
                                duration: 0.36,
                                delay: Math.min(idx * 0.045, 0.28),
                                ease: SITE_EASE,
                              }}
                              whileHover={{ y: -3 }}
                              whileTap={{ scale: 0.99 }}
                              onClick={() => setActiveVideo(vid)}
                              className="group overflow-hidden rounded-xl border border-slate-200 bg-slate-50 text-left shadow-xs cursor-pointer"
                            >
                              <div className="relative flex aspect-video items-center justify-center bg-slate-900 text-white overflow-hidden">
                                {ytId && (
                                  <img
                                    src={`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`}
                                    alt={t(vid.titleEn, vid.titleBn)}
                                    referrerPolicy="no-referrer"
                                    className="h-full w-full object-cover opacity-80 transition-all duration-300 group-hover:scale-105 group-hover:opacity-100"
                                  />
                                )}
                                <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                                  <PlayCircle className="h-12 w-12 text-white drop-shadow transition-transform duration-200 group-hover:scale-110" />
                                </div>
                              </div>
                              <div className="p-4">
                                <p className="text-sm font-bold text-slate-900 line-clamp-2">
                                  {t(vid.titleEn, vid.titleBn)}
                                </p>
                                {vid.date && (
                                  <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                                    {vid.date}
                                  </p>
                                )}
                              </div>
                            </motion.button>
                          );
                        })}
                      </div>
                    )
                  )}
                </motion.div>
              </AnimatePresence>
              </div>
            </motion.section>
          </main>
        </>
      )}

      {/* ==================== PAGE 6: ADMISSION NOTICE ==================== */}
      {activePage === 'admission' && (
        <>
          {renderPageBanner('admission')}
          {renderNoticeTicker()}
          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10 space-y-8">
            <section className="grid grid-cols-1 gap-7 lg:grid-cols-12 items-stretch">
              <motion.div
                {...revealUp(0)}
                className="lg:col-span-6 flex flex-col justify-between overflow-hidden rounded-2xl border border-rose-200/70 bg-gradient-to-br from-white via-white to-rose-50/50 shadow-sm"
              >
                <div className="h-1.5 w-full bg-gradient-to-r from-rose-600 via-amber-500 to-orange-500" aria-hidden="true" />
                <div className="p-5 sm:p-8 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-rose-900">
                    {t(config.admissionNoticeTitleEn, config.admissionNoticeTitleBn)}
                  </h3>
                  <p className="mt-3 whitespace-pre-line text-sm sm:text-[15px] leading-relaxed text-slate-700">
                    {t(config.admissionNoticeBodyEn, config.admissionNoticeBodyBn)}
                  </p>

                  {publicData && publicData.classNames.length > 0 && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <p className="text-xs font-bold text-slate-700">
                        {t('Available Classes & Groups:', 'ভর্তির জন্য নির্ধারিত শ্রেণি ও শাখা:')}
                      </p>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {publicData.classNames.join(' · ')}
                      </p>
                    </div>
                  )}

                  {admissionNotices.length > 0 && (
                    <div className="mt-5 border-t border-slate-100 pt-4">
                      <p className="text-xs font-bold text-slate-700">
                        {t('Related Admission Notices:', 'সংশ্লিষ্ট ভর্তি নোটিশসমূহ:')}
                      </p>
                      <div className="mt-2 space-y-2">
                        {admissionNotices.map((notice) => (
                          <button
                            key={notice.id}
                            type="button"
                            onClick={() => setSelectedNotice(notice)}
                            className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left hover:bg-blue-50/70 cursor-pointer"
                          >
                            <span className="truncate text-xs font-semibold text-slate-800">
                              {t(notice.titleEn, notice.titleBn)}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] text-slate-500 tabular-nums">
                              {notice.date}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                  {settings.phone && (
                    <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                      {t('Admission Helpline:', 'ভর্তি হেল্পলাইন:')}{' '}
                      <strong className="text-slate-900">{settings.phone}</strong>
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setAdmissionModalOpen(true)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {t('Open Circular View', 'সম্পূর্ণ বিজ্ঞপ্তি দেখুন')}
                  </button>
                </div>
                </div>
              </motion.div>

              <motion.div
                {...revealUp(0.08)}
                className="lg:col-span-6 overflow-hidden rounded-2xl border border-emerald-200/70 bg-gradient-to-br from-white via-white to-emerald-50/50 shadow-sm"
              >
                <div className="h-1.5 w-full bg-gradient-to-r from-emerald-600 via-teal-500 to-blue-600" aria-hidden="true" />
                <div className="p-5 sm:p-8">
                <h3 className="font-display text-xl font-bold tracking-tight text-emerald-900">
                  {t('Online Admission Inquiry / Apply', 'অনলাইন ভর্তি আবেদন / তথ্য পাঠান')}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  {t(
                    'Submit your details directly to the campus admissions office.',
                    'ভর্তির জন্য শিক্ষার্থীর প্রাথমিক তথ্য সরাসরি অফিস পোর্টালে পাঠান।'
                  )}
                </p>

                <AnimatePresence>
                  {inqSuccess && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: SITE_EASE }}
                      className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{inqSuccess}</span>
                    </motion.div>
                  )}

                  {inqError && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22, ease: SITE_EASE }}
                      className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                    >
                      {inqError}
                    </motion.div>
                  )}
                </AnimatePresence>

                {otpStep === 'form' ? (
                  <form onSubmit={handleInquirySubmit} className="mt-4 space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        required
                        value={inqStudentName}
                        onChange={(e) => setInqStudentName(e.target.value)}
                        placeholder={t('Student Full Name *', 'শিক্ষার্থীর নাম *')}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        required
                        value={inqGuardianName}
                        onChange={(e) => setInqGuardianName(e.target.value)}
                        placeholder={t('Guardian Name *', 'অভিভাবকের নাম *')}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <input
                        type="tel"
                        required
                        value={inqPhone}
                        onChange={(e) => setInqPhone(e.target.value)}
                        placeholder={t('Mobile Number *', 'মোবাইল নম্বর *')}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <input
                        type="text"
                        required
                        list="public-class-options"
                        value={inqClass}
                        onChange={(e) => setInqClass(e.target.value)}
                        placeholder={t('Applying Class (e.g. Class 6 / HSC) *', 'কোন শ্রেণিতে ভর্তি *')}
                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                      />
                      <datalist id="public-class-options">
                        {(publicData?.classNames ?? []).map((cls) => (
                          <option key={cls} value={cls} />
                        ))}
                      </datalist>
                    </div>

                    <input
                      type="text"
                      value={inqPrevSchool}
                      onChange={(e) => setInqPrevSchool(e.target.value)}
                      placeholder={t('Previous School / Institution (Optional)', 'পূর্ববর্তী শিক্ষাপ্রতিষ্ঠান (ঐচ্ছিক)')}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                    />

                    <textarea
                      rows={3}
                      value={inqMessage}
                      onChange={(e) => setInqMessage(e.target.value)}
                      placeholder={t('Additional Note or Question (Optional)', 'মন্তব্য বা জিজ্ঞাসা (ঐচ্ছিক)')}
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                    />

                    <div className="flex items-center gap-2 rounded-xl border border-blue-100 bg-blue-50/70 px-3 py-2 text-[11px] font-medium text-blue-800">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />
                      <span>
                        {t(
                          'A 6-digit OTP will be sent via SMS (valid for 5 min; resend available after 10 min).',
                          'আবেদন নিশ্চিত করতে মোবাইলে SMS-এ ৬ সংখ্যার OTP পাঠানো হবে (মেয়াদ ৫ মিনিট, পুনরায় পাঠানো যাবে ১০ মিনিট পর)।'
                        )}
                      </span>
                    </div>

                    <button
                      type="submit"
                      disabled={inqSubmitting}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-all hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 cursor-pointer"
                    >
                      {inqSubmitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                      {t('Send Verification OTP', 'ভেরিফিকেশন OTP পাঠান')}
                    </button>
                  </form>
                ) : (
                  <motion.form
                    key="admission-otp-step"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: SITE_EASE }}
                    onSubmit={handleVerifyOtpSubmit}
                    className="mt-4 space-y-4 rounded-2xl border border-emerald-200 bg-white p-4 sm:p-5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-sm font-bold text-emerald-900">
                          <ShieldCheck className="h-4 w-4 text-emerald-600" />
                          <span>{t('Enter SMS Verification OTP', 'SMS ভেরিফিকেশন OTP বসান')}</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {t(
                            `We sent a 6-digit code to ${otpMaskedPhone} for ${inqStudentName.trim()} (${inqClass.trim()}).`,
                            `${inqStudentName.trim()} (${inqClass.trim()}) এর আবেদনের জন্য ${otpMaskedPhone} নম্বরে ৬ সংখ্যার OTP পাঠানো হয়েছে।`
                          )}
                        </p>
                      </div>

                      <div
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold tabular-nums ${
                          otpSecondsLeft <= 0
                            ? 'border-rose-200 bg-rose-50 text-rose-700'
                            : otpSecondsLeft <= 60
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>
                          {otpSecondsLeft > 0
                            ? formatOtpCountdown(otpSecondsLeft)
                            : t('Expired', 'মেয়াদ শেষ')}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {t('6-Digit Confirmation OTP', '৬ সংখ্যার কনফার্মেশন OTP')}
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        autoFocus
                        value={otpCode}
                        onChange={(e) => setOtpCode(normalizeOtpInput(e.target.value))}
                        placeholder="------"
                        className="w-full rounded-xl border-2 border-emerald-300 bg-emerald-50/30 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.45em] text-slate-900 placeholder:text-slate-300 focus:border-emerald-600 focus:bg-white focus:outline-none"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={inqSubmitting}
                      className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-xs sm:text-sm font-bold text-white shadow-sm transition-all hover:from-emerald-700 hover:to-teal-700 disabled:opacity-60 cursor-pointer ${
                        otpCode.length !== 6 || otpSecondsLeft <= 0 ? 'opacity-80' : ''
                      }`}
                    >
                      {inqSubmitting ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      {t('Verify OTP & Submit Application', 'OTP যাচাই করে আবেদন জমা দিন')}
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          setInqError('');
                          setInqSuccess('');
                          resetOtpFlow(true);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" />
                        {t('Edit Form Details', 'তথ্য পরিবর্তন করুন')}
                      </button>

                      <button
                        type="button"
                        disabled={otpResending || otpResendSeconds > 0}
                        onClick={() => void requestAdmissionOtp(true)}
                        className="inline-flex items-center gap-1.5 font-mono font-bold tabular-nums text-emerald-700 hover:text-emerald-900 disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {otpResending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        {otpResendSeconds > 0
                          ? t(
                              `Resend OTP (${formatOtpCountdown(otpResendSeconds)})`,
                              `আবার OTP (${formatOtpCountdown(otpResendSeconds)})`
                            )
                          : t('Resend OTP', 'আবার OTP পাঠান')}
                      </button>
                    </div>
                  </motion.form>
                )}
                </div>
              </motion.div>
            </section>
          </main>
        </>
      )}

      {/* ==================== PAGE 7: CONTACT ==================== */}
      {activePage === 'contact' && (
        <>
          {renderPageBanner('contact')}
          {renderNoticeTicker()}
          <main className="mx-auto max-w-[1280px] px-3 py-7 sm:px-6 sm:py-10 space-y-8">
            <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 items-start">
              <motion.section
                {...revealUp(0)}
                className="lg:col-span-7 overflow-hidden rounded-2xl border border-sky-200/70 bg-white shadow-sm"
              >
                <div className="h-1.5 w-full bg-gradient-to-r from-sky-600 via-teal-500 to-indigo-600" aria-hidden="true" />
                <div className="p-5 sm:p-8 space-y-5">
                <h3 style={{ color: themeColor }} className="font-display text-xl sm:text-2xl font-bold">
                  {t('Campus Office & Contact Information', 'ক্যাম্পাস অফিস ও যোগাযোগ')}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600">
                  {institutionalCodes || settings.collegeSubtitle}
                </p>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-blue-200/80 bg-gradient-to-br from-blue-50/75 to-indigo-50/40 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                      <MapPin className="h-4 w-4 shrink-0 text-blue-600" />
                      <span>{t('Campus Address', 'ক্যাম্পাসের ঠিকানা')}</span>
                    </div>
                    <p className="mt-1.5 text-xs sm:text-sm text-slate-700">
                      {settings.address || settings.collegeSubtitle}
                    </p>
                  </div>

                  <div className="rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50/80 to-orange-50/40 p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>{t('Office Hours', 'অফিস সময়')}</span>
                    </div>
                    <p className="mt-1.5 text-xs sm:text-sm text-slate-700">
                      {t(config.contactOfficeHoursEn, config.contactOfficeHoursBn)}
                    </p>
                  </div>

                  {settings.phone && (
                    <a
                      href={`tel:${settings.phone}`}
                      className="rounded-xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/80 to-teal-50/40 p-4 hover:border-emerald-400 transition-colors"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                        <Phone className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{t('Helpline Phone', 'হেল্পলাইন ফোন')}</span>
                      </div>
                      <p className="mt-1.5 font-mono text-sm font-semibold text-emerald-800 tabular-nums">
                        {settings.phone}
                      </p>
                    </a>
                  )}

                  {settings.email && (
                    <a
                      href={`mailto:${settings.email}`}
                      className="rounded-xl border border-rose-200/80 bg-gradient-to-br from-rose-50/80 to-pink-50/40 p-4 hover:border-rose-400 transition-colors"
                    >
                      <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                        <Mail className="h-4 w-4 shrink-0 text-rose-600" />
                        <span>{t('Official Email', 'অফিসিয়াল ইমেইল')}</span>
                      </div>
                      <p className="mt-1.5 text-xs sm:text-sm font-semibold text-rose-800 break-all">
                        {settings.email}
                      </p>
                    </a>
                  )}
                </div>

                <div className="border-t border-slate-100 pt-4">
                  <p className="mb-3 text-xs font-bold text-slate-700">
                    {t('Direct Portal Sign In', 'ড্যাশবোর্ড লগইন')}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {loginMenuItems.map((item, idx) => {
                      const Icon = item.icon;
                      const roleStyles: Record<LoginOptionTarget, { card: string; icon: string }> = {
                        admin: { card: 'border-indigo-200/80 hover:border-indigo-400 hover:bg-indigo-50/60', icon: 'bg-gradient-to-br from-indigo-600 to-blue-600 text-white' },
                        staff: { card: 'border-teal-200/80 hover:border-teal-400 hover:bg-teal-50/60', icon: 'bg-gradient-to-br from-teal-600 to-cyan-600 text-white' },
                        student: { card: 'border-emerald-200/80 hover:border-emerald-400 hover:bg-emerald-50/60', icon: 'bg-gradient-to-br from-emerald-600 to-green-600 text-white' },
                        teacher: { card: 'border-amber-200/80 hover:border-amber-400 hover:bg-amber-50/60', icon: 'bg-gradient-to-br from-amber-500 to-orange-600 text-white' },
                      };
                      const rs = roleStyles[item.context];
                      return (
                        <motion.button
                          key={item.context}
                          type="button"
                          {...revealUp(idx * 0.045, 10)}
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.99 }}
                          onClick={() => handleLoginChoice(item.role, item.context)}
                          className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left transition-colors cursor-pointer ${rs.card}`}
                        >
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-xs ${rs.icon}`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-slate-900">
                              {t(item.labelEn, item.labelBn)}
                            </span>
                            <span className="block truncate text-[11px] text-slate-500">
                              {t(item.subEn, item.subBn)}
                            </span>
                          </span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>
                </div>
              </motion.section>

              <div className="lg:col-span-5">{renderNoticeBoardCard()}</div>
            </div>
          </main>
        </>
      )}
        </motion.div>
      </AnimatePresence>

      {/* Contact & Institutional Footer */}
      <footer
        style={{
          background: `linear-gradient(130deg, ${themeColor} 0%, #0f172a 58%, #0f4c5c 100%)`,
        }}
        className="mt-10 border-t-4 border-amber-400 text-white"
      >
        <div className="mx-auto max-w-[1280px] px-4 py-10 sm:px-6">
          <motion.div
            {...revealUp(0, 14)}
            className="grid grid-cols-1 gap-8 md:grid-cols-3"
          >
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                {settings.collegeName}
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-blue-100/90">
                {institutionalCodes || settings.collegeSubtitle}
              </p>
              <p className="mt-3 text-xs text-blue-200">
                {t(config.footerNoteEn, config.footerNoteBn)}
              </p>
            </div>

            <div>
              <h4 className="text-sm font-bold text-white">
                {t('Contact & Office Hours', 'যোগাযোগ ও অফিস সময়')}
              </h4>
              <ul className="mt-3 space-y-2 text-xs text-blue-100">
                {settings.address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{settings.address}</span>
                  </li>
                )}
                {settings.phone && (
                  <li className="flex items-center gap-2 font-mono tabular-nums">
                    <Phone className="h-3.5 w-3.5 shrink-0" />
                    <span>{settings.phone}</span>
                  </li>
                )}
                {settings.email && (
                  <li className="flex items-center gap-2 break-all">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span>{settings.email}</span>
                  </li>
                )}
                <li className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>{t(config.contactOfficeHoursEn, config.contactOfficeHoursBn)}</span>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-bold text-white">
                {t('Pages & Portal Login', 'পেজ ও পোর্টাল লগইন')}
              </h4>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {loginMenuItems.map((item) => (
                  <button
                    key={item.context}
                    type="button"
                    onClick={() => handleLoginChoice(item.role, item.context)}
                    className="rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-left text-xs font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer"
                  >
                    {t(item.labelEn, item.labelBn)}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>

          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/15 pt-5 text-xs text-blue-100/90 sm:flex-row">
            <span className="text-center sm:text-left">{t(config.footerNoteEn, config.footerNoteBn)}</span>
            <a href="tel:01346614732" className="hover:text-white transition-colors">
              Software Developed By Shoriful Islam · 01346614732
            </a>
          </div>
        </div>
      </footer>

      {/* Notice Detail Modal */}
      <AnimatePresence>
        {selectedNotice && (
          <motion.div
            key="notice-detail-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={modalBackdropTransition}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => setSelectedNotice(null)}
          >
            <motion.div
              {...modalCardVariants}
              className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500 tabular-nums">
                    {selectedNotice.date} · {selectedNotice.category}
                  </p>
                  <h3 className="mt-1 font-display text-lg sm:text-xl font-bold text-slate-900">
                    {t(selectedNotice.titleEn, selectedNotice.titleBn)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNotice(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {selectedNotice.imageUrl && (
                <img
                  src={selectedNotice.imageUrl}
                  alt={t(selectedNotice.titleEn, selectedNotice.titleBn)}
                  referrerPolicy="no-referrer"
                  className="mt-4 w-full rounded-xl border border-slate-200 bg-slate-50 object-contain max-h-72 sm:max-h-96"
                />
              )}
              <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {t(selectedNotice.detailsEn, selectedNotice.detailsBn)}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* All Notices Modal */}
      <AnimatePresence>
        {allNoticesModalOpen && (
          <motion.div
            key="all-notices-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={modalBackdropTransition}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => setAllNoticesModalOpen(false)}
          >
            <motion.div
              {...modalCardVariants}
              className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h3 style={{ color: themeColor }} className="font-display text-lg sm:text-xl font-bold">
                  {t('All Official Notices', 'সকল নোটিশ ও বিজ্ঞপ্তি')}
                </h3>
                <button
                  type="button"
                  onClick={() => setAllNoticesModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="mt-4 divide-y divide-slate-100">
                {combinedNotices.map((notice) => (
                  <button
                    key={notice.id}
                    type="button"
                    onClick={() => {
                      setAllNoticesModalOpen(false);
                      setSelectedNotice(notice);
                    }}
                    className="block w-full py-3.5 text-left hover:bg-slate-50 rounded-lg px-2 transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-500 tabular-nums">
                      {notice.date} · {notice.category}
                    </p>
                    <p className="mt-1 text-sm font-bold text-slate-900">
                      {t(notice.titleEn, notice.titleBn)}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                      {t(notice.detailsEn, notice.detailsBn)}
                    </p>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Admission Notice Modal */}
      <AnimatePresence>
        {admissionModalOpen && (
          <motion.div
            key="admission-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={modalBackdropTransition}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => setAdmissionModalOpen(false)}
          >
            <motion.div
              {...modalCardVariants}
              className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-semibold text-slate-500">{settings.collegeName}</p>
                  <h3 style={{ color: themeColor }} className="mt-1 font-display text-lg sm:text-xl font-bold">
                    {t(config.admissionNoticeTitleEn, config.admissionNoticeTitleBn)}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAdmissionModalOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {t(config.admissionNoticeBodyEn, config.admissionNoticeBodyBn)}
              </p>
              <div className="mt-5 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setAdmissionModalOpen(false);
                    navigateTo('admission');
                  }}
                  style={{ backgroundColor: themeColor }}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  {t('Open Admission Page & Apply', 'ভর্তি পেজ ও আবেদন ফরম খুলুন')}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Gallery Lightbox Modal with Prev/Next */}
      <AnimatePresence>
        {lightboxItem && lightboxIdx !== null && (
          <motion.div
            key="lightbox-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={modalBackdropTransition}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/92 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => setLightboxIdx(null)}
          >
            <motion.div
              {...modalCardVariants}
              className="relative max-w-4xl w-full"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="absolute -top-10 right-0 rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="relative flex items-center justify-center">
                {config.gallery.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIdx(
                        (lightboxIdx - 1 + config.gallery.length) % config.gallery.length
                      )
                    }
                    className="absolute left-2 z-10 rounded-full bg-black/55 p-2 text-white hover:bg-black/80"
                  >
                    <ChevronLeft className="h-5 w-5 sm:h-6 sm:w-6" />
                  </button>
                )}
                <AnimatePresence mode="wait">
                  <motion.img
                    key={lightboxItem.id || lightboxIdx}
                    src={lightboxItem.imageUrl}
                    alt={t(lightboxItem.captionEn, lightboxItem.captionBn)}
                    referrerPolicy="no-referrer"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.24, ease: SITE_EASE }}
                    className="max-h-[75vh] sm:max-h-[80vh] w-full rounded-xl object-contain bg-black"
                  />
                </AnimatePresence>
                {config.gallery.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIdx((lightboxIdx + 1) % config.gallery.length)
                    }
                    className="absolute right-2 z-10 rounded-full bg-black/55 p-2 text-white hover:bg-black/80"
                  >
                    <ChevronRight className="h-5 w-5 sm:h-6 sm:w-6" />
                  </button>
                )}
              </div>

              {(lightboxItem.captionEn || lightboxItem.captionBn) && (
                <p className="mt-3 text-center text-xs sm:text-sm font-semibold text-white">
                  {t(lightboxItem.captionEn, lightboxItem.captionBn)}
                </p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Video Player Modal */}
      <AnimatePresence>
        {activeVideo && (
          <motion.div
            key="video-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={modalBackdropTransition}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-4 backdrop-blur-xs"
            onClick={() => setActiveVideo(null)}
          >
            <motion.div
              {...modalCardVariants}
              className="w-full max-w-3xl overflow-hidden rounded-2xl bg-slate-900 p-4 text-white shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 gap-2">
                <h3 className="font-display text-sm sm:text-base font-bold truncate">
                  {t(activeVideo.titleEn, activeVideo.titleBn)}
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveVideo(null)}
                  className="rounded-lg bg-white/10 p-1.5 hover:bg-white/20 shrink-0"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {extractYoutubeId(activeVideo.videoUrl) ? (
                <iframe
                  src={`https://www.youtube.com/embed/${extractYoutubeId(activeVideo.videoUrl)}`}
                  title={activeVideo.titleEn}
                  className="aspect-video w-full rounded-xl"
                  allowFullScreen
                />
              ) : safeExternalUrl(activeVideo.videoUrl) ? (
                <div className="py-12 text-center">
                  <a
                    href={safeExternalUrl(activeVideo.videoUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white"
                  >
                    <PlayCircle className="h-4 w-4" />
                    {t('Open Video Link', 'ভিডিও লিংক খুলুন')}
                  </a>
                </div>
              ) : (
                <div className="py-12 text-center text-sm text-white/75">
                  {t('Invalid or unavailable video link.', 'ভিডিও লিংকটি উপলব্ধ নয়।')}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
