import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Image as ImageIcon,
  LogIn,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  Phone,
  ShieldCheck,
  Shirt,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  CollegeSettings,
  ScrollingNotice,
  UserRole,
  WebsiteGalleryItem,
  WebsiteNoticeItem,
} from '../types/college';
import { resolveWebsiteConfig } from '../utils/websiteDefaults';

export type LoginOptionTarget = 'admin' | 'staff' | 'student' | 'teacher';

interface PublicWebsiteViewProps {
  settings: CollegeSettings;
  publicNotices?: ScrollingNotice[];
  onSelectLogin: (role: UserRole, context: LoginOptionTarget) => void;
  previewMode?: boolean;
  onExitPreview?: () => void;
}

export function PublicWebsiteView({
  settings,
  publicNotices,
  onSelectLogin,
  previewMode = false,
  onExitPreview,
}: PublicWebsiteViewProps) {
  const config = useMemo(() => resolveWebsiteConfig(settings), [settings]);
  const [lang, setLang] = useState<'bn' | 'en'>(config.defaultLanguage || 'bn');
  const [slideIdx, setSlideIdx] = useState(0);
  const [loginDropdownOpen, setLoginDropdownOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedNotice, setSelectedNotice] = useState<WebsiteNoticeItem | null>(null);
  const [allNoticesModalOpen, setAllNoticesModalOpen] = useState(false);
  const [admissionModalOpen, setAdmissionModalOpen] = useState(false);
  const [lightboxItem, setLightboxItem] = useState<WebsiteGalleryItem | null>(null);

  const loginMenuRef = useRef<HTMLDivElement | null>(null);
  const themeColor = config.themeColor || '#16277a';

  useEffect(() => {
    setLang(config.defaultLanguage || 'bn');
  }, [config.defaultLanguage]);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (loginMenuRef.current && !loginMenuRef.current.contains(event.target as Node)) {
        setLoginDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const slides = config.heroSlides;
  const safeSlideIdx = slides.length > 0 ? slideIdx % slides.length : 0;
  const activeSlide = slides[safeSlideIdx];

  useEffect(() => {
    if (slides.length <= 1) return;
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const timer = window.setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [slides.length]);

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
        date: (n.updatedAt || n.createdAt || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
        category: n.priority === 'urgent' ? 'Admission' : 'Notice',
        isTicker: true,
        isActive: true,
      }));
    return [...siteNotices, ...portalNotices];
  }, [config.notices, publicNotices, settings.notices]);

  const tickerNotices = useMemo(() => {
    const items = combinedNotices.filter((n) => n.isTicker);
    return items.length > 0 ? items : combinedNotices;
  }, [combinedNotices]);

  const scrollToSection = (sectionId: string) => {
    setMobileMenuOpen(false);
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleLoginChoice = (role: UserRole, context: LoginOptionTarget) => {
    setLoginDropdownOpen(false);
    setMobileMenuOpen(false);
    onSelectLogin(role, context);
  };

  const t = (enText: string, bnText: string) => (lang === 'bn' ? bnText || enText : enText || bnText);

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

  const navLinks = [
    { id: 'hero-section', labelEn: 'Home', labelBn: 'হোম' },
    { id: 'about-section', labelEn: 'About Us', labelBn: 'আমাদের সম্পর্কে' },
    { id: 'academic-section', labelEn: 'Academic', labelBn: 'একাডেমিক' },
    { id: 'dress-code-section', labelEn: 'Dress Code', labelBn: 'কলেজের পোশাকবিধি' },
    { id: 'gallery-section', labelEn: 'Gallery', labelBn: 'গ্যালারি' },
    { id: 'admission-section', labelEn: 'Admission Notice', labelBn: 'এডমিশন নোটিশ' },
    { id: 'contact-section', labelEn: 'Contact', labelBn: 'যোগাযোগ' },
  ];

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

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {previewMode && onExitPreview && (
        <div className="sticky top-0 z-50 flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
          <span>
            {t(
              'Live Preview Mode — Visitors see this homepage before logging in.',
              'লাইভ প্রিভিউ মোড — লগইন করার আগে ভিজিটররা এই ওয়েবসাইটটি দেখতে পাবেন।'
            )}
          </span>
          <button
            type="button"
            onClick={onExitPreview}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('Back to Website Control', 'ওয়েবসাইট কন্ট্রোলে ফিরুন')}
          </button>
        </div>
      )}

      {/* Top Royal-Blue Identity & Contact Bar */}
      <div style={{ backgroundColor: themeColor }} className="text-white">
        <div className="mx-auto flex max-w-[1260px] flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          {/* Left: Logo + Institution Name & Codes */}
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/85 bg-white shadow-xs">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.collegeName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain p-1"
                />
              ) : (
                <svg viewBox="0 0 36 36" className="h-10 w-10" aria-hidden="true">
                  <circle cx="18" cy="18" r="17" fill={themeColor} />
                  <path d="M18 8L28 13L18 18L8 13L18 8Z" fill="#FFFFFF" />
                  <path
                    d="M11.5 16.5V22.5C11.5 24.4 14.4 26 18 26C21.6 26 24.5 24.4 24.5 22.5V16.5L18 19.8L11.5 16.5Z"
                    fill="#CBD5E1"
                  />
                </svg>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl lg:text-2xl truncate">
                {settings.collegeName}
              </h1>
              <p className="mt-0.5 text-xs text-blue-100/95 line-clamp-2 sm:line-clamp-1">
                {institutionalCodes || settings.collegeSubtitle}
              </p>
            </div>
          </div>

          {/* Right: Email, Phone & Language Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end lg:shrink-0">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-blue-50">
              {settings.email && (
                <a
                  href={`mailto:${settings.email}`}
                  className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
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

            <div className="flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 p-1 shrink-0">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-full px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                  lang === 'en' ? 'bg-white text-slate-900 shadow-xs' : 'text-white hover:bg-white/15'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('bn')}
                className={`rounded-full px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                  lang === 'bn' ? 'bg-white text-slate-900 shadow-xs' : 'text-white hover:bg-white/15'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sticky White Main Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white shadow-xs">
        <div className="mx-auto flex h-16 max-w-[1260px] items-center justify-between gap-4 px-4 sm:px-6">
          {/* Desktop Navigation Links */}
          <nav
            className="hidden lg:flex items-center gap-5 xl:gap-6 text-[13px] xl:text-sm font-semibold text-slate-800"
            aria-label="Primary Navigation"
          >
            {navLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="py-2 text-slate-800 hover:text-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t(item.labelEn, item.labelBn)}
              </button>
            ))}
          </nav>

          {/* Mobile Brand / Menu Toggle */}
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <span className="text-sm font-bold text-slate-800 whitespace-nowrap">
              {t('Menu', 'মেনু')}
            </span>
          </div>

          {/* Right CTA + 4-Option Login Dropdown */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setAdmissionModalOpen(true)}
              style={{ backgroundColor: themeColor }}
              className="inline-flex min-h-[38px] items-center justify-center rounded-full px-4 py-2 text-xs sm:text-[13px] font-bold text-white shadow-xs transition-opacity hover:opacity-92 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(config.admissionButtonLabelEn, config.admissionButtonLabelBn)}
            </button>

            <div className="relative" ref={loginMenuRef}>
              <button
                type="button"
                onClick={() => setLoginDropdownOpen((v) => !v)}
                aria-expanded={loginDropdownOpen}
                aria-haspopup="menu"
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-blue-400/80 bg-white px-3.5 py-2 text-xs sm:text-[13px] font-bold text-blue-800 transition-colors hover:bg-blue-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>{t('Login', 'লগইন')}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${
                    loginDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {loginDropdownOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl z-50"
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
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-100 bg-white px-4 py-3 lg:hidden">
            <div className="grid grid-cols-2 gap-2">
              {navLinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-left text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {t(item.labelEn, item.labelBn)}
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      {/* Hero Campus Slider */}
      <section id="hero-section" className="relative w-full overflow-hidden bg-slate-900">
        <div className="relative h-[320px] sm:h-[420px] lg:h-[480px] w-full">
          {activeSlide?.imageUrl ? (
            <img
              src={activeSlide.imageUrl}
              alt={t(activeSlide.titleEn, activeSlide.titleBn)}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          ) : (
            <div
              className="relative flex h-full w-full items-center justify-center overflow-hidden"
              style={{
                background: `linear-gradient(120deg, ${themeColor} 0%, #1e3a8a 48%, #0f172a 100%)`,
              }}
            >
              {/* Subtle Architectural Campus Silhouette Backdrop */}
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

              <div className="relative z-10 mx-auto max-w-3xl px-6 text-center text-white">
                <p className="text-xs sm:text-sm font-semibold tracking-wider text-blue-200 uppercase">
                  {settings.academicSession ? `${t('Session', 'শিক্ষাবর্ষ')} ${settings.academicSession}` : settings.collegeSubtitle}
                </p>
                <h2 className="mt-2 font-display text-2xl sm:text-4xl lg:text-[42px] font-bold leading-tight text-balance">
                  {activeSlide
                    ? t(activeSlide.titleEn, activeSlide.titleBn)
                    : settings.collegeName}
                </h2>
                <p className="mt-3 text-sm sm:text-base text-blue-100/90 max-w-xl mx-auto">
                  {settings.collegeSubtitle}
                </p>
              </div>
            </div>
          )}

          {/* Subtle gradient scrim for legibility */}
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/10"
            aria-hidden="true"
          />

          {/* Bottom-Left Tagline Pill matching screenshot */}
          {activeSlide && (t(activeSlide.badgeEn, activeSlide.badgeBn) || t(activeSlide.titleEn, activeSlide.titleBn)) && (
            <div className="absolute bottom-8 left-4 sm:bottom-10 sm:left-10 lg:left-24 z-20 max-w-[85vw]">
              <div
                style={{ color: themeColor }}
                className="inline-flex items-center rounded-full bg-white/95 px-5 py-2 text-xs sm:text-sm font-bold shadow-md backdrop-blur-xs"
              >
                {t(activeSlide.badgeEn, activeSlide.badgeBn) || t(activeSlide.titleEn, activeSlide.titleBn)}
              </div>
            </div>
          )}

          {/* Carousel Controls */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
                className="absolute top-1/2 left-3 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white transition-colors hover:bg-black/55 cursor-pointer"
                aria-label="Previous slide"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
                className="absolute top-1/2 right-3 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-black/35 text-white transition-colors hover:bg-black/55 cursor-pointer"
                aria-label="Next slide"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
              <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 flex items-center gap-2 z-20">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    aria-label={`Slide ${idx + 1}`}
                    className={`h-2.5 w-2.5 rounded-full transition-all cursor-pointer ${
                      idx === safeSlideIdx ? 'bg-slate-950 ring-2 ring-white' : 'bg-white/70 hover:bg-white'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Royal-Blue Scrolling Notice Ticker Bar */}
      <div
        style={{ backgroundColor: themeColor }}
        className="campus-marquee-wrapper overflow-hidden border-y border-white/15 py-2.5 text-white"
      >
        {tickerNotices.length > 0 ? (
          <div className="campus-marquee-track items-center gap-10">
            {[...tickerNotices, ...tickerNotices].map((notice, index) => (
              <button
                key={`${notice.id}_${index}`}
                type="button"
                onClick={() => setSelectedNotice(notice)}
                className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white hover:text-blue-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{t(notice.titleEn, notice.titleBn)}</span>
                <span className="text-blue-200/75" aria-hidden="true">
                  | ·
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="mx-auto max-w-[1260px] px-4 text-xs sm:text-sm font-medium text-blue-100">
            {settings.collegeName} — {settings.collegeSubtitle}
          </div>
        )}
      </div>

      {/* Primary Content Grid: Left (About + Principal Message) & Right (Notice Board) */}
      <main className="mx-auto max-w-[1260px] px-4 py-10 sm:px-6 lg:py-12">
        <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 items-start">
          {/* Left Column (About + Principal Message) */}
          <div className="space-y-7 lg:col-span-8">
            <section
              id="about-section"
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
            >
              <div style={{ backgroundColor: themeColor }} className="h-1 w-full" aria-hidden="true" />
              <div className="p-6 sm:p-8">
                <h2
                  style={{ color: themeColor }}
                  className="font-display text-2xl sm:text-3xl font-bold tracking-tight"
                >
                  {t(config.aboutTitleEn, config.aboutTitleBn)}
                </h2>

                {config.aboutImageUrl && (
                  <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                    <img
                      src={config.aboutImageUrl}
                      alt={t(config.aboutTitleEn, config.aboutTitleBn)}
                      referrerPolicy="no-referrer"
                      className="max-h-72 w-full object-cover"
                    />
                  </div>
                )}

                <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-slate-700">
                  {t(config.aboutBodyEn, config.aboutBodyBn)}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
                  {settings.academicSession && (
                    <span>
                      {t('Session', 'শিক্ষাবর্ষ')}: <strong className="text-slate-800">{settings.academicSession}</strong>
                    </span>
                  )}
                  {settings.eiinCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {t('EIIN', 'ইআইআইএন')}: <strong className="text-slate-800">{settings.eiinCode}</strong>
                      </span>
                    </>
                  )}
                  {settings.address && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{settings.address}</span>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Principal's Message Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
                <div className="flex h-28 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {config.principalPhotoUrl ? (
                    <img
                      src={config.principalPhotoUrl}
                      alt={settings.principalName || 'Principal'}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center p-2 text-slate-400">
                      <GraduationCap className="h-8 w-8" />
                      <span className="mt-1 text-[10px] font-semibold">
                        {t('Principal', 'অধ্যক্ষ')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h3
                    style={{ color: themeColor }}
                    className="font-display text-xl font-bold tracking-tight"
                  >
                    {t(config.principalMessageTitleEn, config.principalMessageTitleBn)}
                  </h3>
                  {settings.principalName && (
                    <p className="mt-1 text-xs font-semibold text-slate-500">
                      {settings.principalName}
                    </p>
                  )}
                  <p className="mt-3 whitespace-pre-line text-sm sm:text-[15px] leading-relaxed text-slate-700">
                    {t(config.principalMessageEn, config.principalMessageBn)}
                  </p>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Notice Board Card */}
          <aside className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2 min-w-0">
                  <Megaphone style={{ color: themeColor }} className="h-5 w-5 shrink-0" />
                  <h2
                    style={{ color: themeColor }}
                    className="font-display text-lg font-bold tracking-tight truncate"
                  >
                    {t('Notice Board', 'নোটিশ বোর্ড')}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setAllNoticesModalOpen(true)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t('View All', 'সব দেখুন')}
                </button>
              </div>

              {combinedNotices.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  {t('No notices published yet.', 'এখনও কোনো নোটিশ প্রকাশিত হয়নি।')}
                </div>
              ) : (
                <div className="mt-3 divide-y divide-slate-100">
                  {combinedNotices.slice(0, 6).map((notice) => (
                    <button
                      key={notice.id}
                      type="button"
                      onClick={() => setSelectedNotice(notice)}
                      className="block w-full py-3.5 text-left transition-colors hover:bg-slate-50/80 rounded-lg px-2 -mx-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500">
                        <Calendar className="h-3 w-3 shrink-0" />
                        <span className="font-mono tabular-nums">{notice.date}</span>
                        <span aria-hidden="true">·</span>
                        <span>{notice.category}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-slate-800 line-clamp-2">
                        {t(notice.titleEn, notice.titleBn)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Academic Programs Section */}
        <section id="academic-section" className="mt-14 pt-6 border-t border-slate-200">
          <div className="max-w-2xl">
            <h2
              style={{ color: themeColor }}
              className="font-display text-2xl sm:text-3xl font-bold tracking-tight"
            >
              {t('Academic Programs & Divisions', 'একাডেমিক বিভাগসমূহ')}
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              {t(
                'Structured curriculum, regular assessments, and practical laboratory guidance.',
                'সমন্বিত পাঠ্যক্রম, নিয়মিত মূল্যায়ন ও ব্যবহারিক শিক্ষার মাধ্যমে শিক্ষার্থীদের দক্ষতা উন্নয়ন।'
              )}
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            {config.academicCards.map((card) => (
              <div
                key={card.id}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div
                  style={{ backgroundColor: `${themeColor}14`, color: themeColor }}
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                >
                  <BookOpen className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-lg font-bold text-slate-900">
                  {t(card.titleEn, card.titleBn)}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {t(card.descriptionEn, card.descriptionBn)}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Admission Notice & Dress Code Split */}
        <section
          id="admission-section"
          className="mt-14 grid grid-cols-1 gap-7 lg:grid-cols-2 items-stretch"
        >
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs">
            <div>
              <h2
                style={{ color: themeColor }}
                className="font-display text-xl sm:text-2xl font-bold tracking-tight"
              >
                {t(config.admissionNoticeTitleEn, config.admissionNoticeTitleBn)}
              </h2>
              <p className="mt-3 whitespace-pre-line text-sm sm:text-[15px] leading-relaxed text-slate-700">
                {t(config.admissionNoticeBodyEn, config.admissionNoticeBodyBn)}
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              {settings.phone && (
                <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                  {t('Admission Desk:', 'ভর্তি তথ্য:')}{' '}
                  <strong className="text-slate-900">{settings.phone}</strong>
                </span>
              )}
              <button
                type="button"
                onClick={() => setAdmissionModalOpen(true)}
                style={{ backgroundColor: themeColor }}
                className="rounded-xl px-4 py-2 text-xs font-bold text-white hover:opacity-92 cursor-pointer"
              >
                {t('Read Full Circular', 'সম্পূর্ণ বিজ্ঞপ্তি পড়ুন')}
              </button>
            </div>
          </div>

          <div
            id="dress-code-section"
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs"
          >
            <div>
              <div className="flex items-center gap-2.5">
                <Shirt style={{ color: themeColor }} className="h-5 w-5 shrink-0" />
                <h2
                  style={{ color: themeColor }}
                  className="font-display text-xl sm:text-2xl font-bold tracking-tight"
                >
                  {t(config.dressCodeTitleEn, config.dressCodeTitleBn)}
                </h2>
              </div>
              <p className="mt-3 whitespace-pre-line text-sm sm:text-[15px] leading-relaxed text-slate-700">
                {t(config.dressCodeBodyEn, config.dressCodeBodyBn)}
              </p>
            </div>
            <p className="mt-6 border-t border-slate-100 pt-4 text-xs font-medium text-slate-500">
              {t(
                'Student ID card must be carried on campus at all times.',
                'ক্যাম্পাসে অবস্থানকালে সকল শিক্ষার্থীর সাথে নির্ধারিত আইডি কার্ড থাকা বাধ্যতামূলক।'
              )}
            </p>
          </div>
        </section>

        {/* Campus Photo Gallery */}
        <section id="gallery-section" className="mt-14 pt-6 border-t border-slate-200">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                style={{ color: themeColor }}
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight"
              >
                {t('Campus Gallery', 'ক্যাম্পাস গ্যালারি')}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {t(
                  'Moments from academic events, campus life, and student achievements.',
                  'শিক্ষা কার্যক্রম, ক্যাম্পাস জীবন ও বিভিন্ন অনুষ্ঠানের স্থিরচিত্র।'
                )}
              </p>
            </div>
          </div>

          {config.gallery.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
              <ImageIcon className="mx-auto h-9 w-9 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                {t('No gallery photos added yet', 'গ্যালারিতে এখনও কোনো ছবি যোগ করা হয়নি')}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {t(
                  'Admins can upload campus photos from the Website Control section.',
                  'অ্যাডমিন প্যানেলের ওয়েবসাইট কন্ট্রোল থেকে ক্যাম্পাসের ছবি আপলোড করা যাবে।'
                )}
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {config.gallery.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLightboxItem(item)}
                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-xs cursor-pointer"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                    <img
                      src={item.imageUrl}
                      alt={t(item.captionEn, item.captionBn)}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-103"
                    />
                  </div>
                  {(item.captionEn || item.captionBn) && (
                    <div className="px-4 py-3">
                      <p className="truncate text-sm font-semibold text-slate-800">
                        {t(item.captionEn, item.captionBn)}
                      </p>
                    </div>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Contact & Institutional Footer */}
      <footer id="contact-section" style={{ backgroundColor: themeColor }} className="mt-14 text-white">
        <div className="mx-auto max-w-[1260px] px-4 py-10 sm:px-6">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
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
                  <li className="flex items-center gap-2">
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
                {t('Quick Portal Login', 'পোর্টাল লগইন')}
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
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/15 pt-5 text-xs text-blue-100/90 sm:flex-row">
            <span>{t(config.footerNoteEn, config.footerNoteBn)}</span>
            <a href="tel:01346614732" className="hover:text-white transition-colors">
              Software Developed By Shoriful Islam · 01346614732
            </a>
          </div>
        </div>
      </footer>

      {/* Notice Detail Modal */}
      {selectedNotice && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setSelectedNotice(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 tabular-nums">
                  {selectedNotice.date} · {selectedNotice.category}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-slate-900">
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
                className="mt-4 w-full rounded-xl border border-slate-200 object-contain max-h-80"
              />
            )}
            <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {t(selectedNotice.detailsEn, selectedNotice.detailsBn)}
            </p>
          </div>
        </div>
      )}

      {/* All Notices Modal */}
      {allNoticesModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setAllNoticesModalOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 style={{ color: themeColor }} className="font-display text-xl font-bold">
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
                  className="block w-full py-3.5 text-left hover:bg-slate-50 rounded-lg px-2 cursor-pointer"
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
          </div>
        </div>
      )}

      {/* Admission Notice Modal */}
      {admissionModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setAdmissionModalOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-semibold text-slate-500">{settings.collegeName}</p>
                <h3 style={{ color: themeColor }} className="mt-1 font-display text-xl font-bold">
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
            <div className="mt-5 rounded-xl bg-slate-50 p-4 text-xs text-slate-600 space-y-1">
              {settings.address && (
                <p>
                  <strong>{t('Campus:', 'ঠিকানা:')}</strong> {settings.address}
                </p>
              )}
              {settings.phone && (
                <p className="font-mono tabular-nums">
                  <strong>{t('Helpline:', 'হেল্পলাইন:')}</strong> {settings.phone}
                </p>
              )}
              {settings.email && (
                <p>
                  <strong>{t('Email:', 'ইমেইল:')}</strong> {settings.email}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Gallery Lightbox Modal */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
          onClick={() => setLightboxItem(null)}
        >
          <div className="relative max-w-4xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxItem(null)}
              className="absolute -top-10 right-0 rounded-lg bg-white/15 p-2 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={lightboxItem.imageUrl}
              alt={t(lightboxItem.captionEn, lightboxItem.captionBn)}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] w-full rounded-xl object-contain bg-black"
            />
            {(lightboxItem.captionEn || lightboxItem.captionBn) && (
              <p className="mt-3 text-center text-sm font-semibold text-white">
                {t(lightboxItem.captionEn, lightboxItem.captionBn)}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
