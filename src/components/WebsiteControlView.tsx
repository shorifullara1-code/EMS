import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Eye,
  Globe,
  Image as ImageIcon,
  Inbox,
  Loader2,
  Megaphone,
  Phone,
  Plus,
  Save,
  Shirt,
  Sliders,
  Trash2,
  Upload,
  UserCheck,
  Video,
} from 'lucide-react';
import type {
  CollegeSettings,
  PublicWebsiteData,
  ScrollingNotice,
  WebsiteAcademicCard,
  WebsiteConfig,
  WebsiteDownloadItem,
  WebsiteGalleryItem,
  WebsiteGoverningMember,
  WebsiteHeroSlide,
  WebsiteNoticeItem,
  WebsiteVideoItem,
} from '../types/college';
import { generateId, resizeImageFile } from '../utils/formatters';
import { resolveWebsiteConfig } from '../utils/websiteDefaults';
import { PublicWebsiteView } from './PublicWebsiteView';

export interface SaveWebsiteResult {
  ok: boolean;
  syncedToSupabase?: boolean;
  error?: string;
  missingWebsiteColumn?: boolean;
}

interface WebsiteControlViewProps {
  settings: CollegeSettings;
  notices?: ScrollingNotice[];
  publicData?: PublicWebsiteData | null;
  onUpdateSettings: (patch: Partial<CollegeSettings>) => void;
  onSaveWebsiteSettings?: (patch: Partial<CollegeSettings>) => Promise<SaveWebsiteResult>;
}

type EditorTab =
  | 'general'
  | 'hero'
  | 'notices'
  | 'about'
  | 'academic'
  | 'gallery'
  | 'admission'
  | 'inquiries';

const THEME_PRESETS = [
  { label: 'Royal Navy', color: '#16277a' },
  { label: 'Deep Cobalt', color: '#1e3a8a' },
  { label: 'Midnight Slate', color: '#0f172a' },
  { label: 'Emerald Green', color: '#065f46' },
  { label: 'Crimson Maroon', color: '#881337' },
];

export function WebsiteControlView({
  settings,
  notices,
  publicData,
  onUpdateSettings,
  onSaveWebsiteSettings,
}: WebsiteControlViewProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>('general');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState('');
  const [saveError, setSaveError] = useState('');
  const [missingColumnError, setMissingColumnError] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [collegeName, setCollegeName] = useState(settings.collegeName);
  const [collegeSubtitle, setCollegeSubtitle] = useState(settings.collegeSubtitle);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [email, setEmail] = useState(settings.email ?? '');
  const [eiinCode, setEiinCode] = useState(settings.eiinCode ?? '');
  const [principalName, setPrincipalName] = useState(settings.principalName ?? '');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl ?? '');
  const [config, setConfig] = useState<WebsiteConfig>(() => resolveWebsiteConfig(settings));
  const configRef = useRef<WebsiteConfig>(config);
  configRef.current = config;

  useEffect(() => {
    setCollegeName(settings.collegeName);
    setCollegeSubtitle(settings.collegeSubtitle);
    setAddress(settings.address);
    setPhone(settings.phone);
    setEmail(settings.email ?? '');
    setEiinCode(settings.eiinCode ?? '');
    setPrincipalName(settings.principalName ?? '');
    setLogoUrl(settings.logoUrl ?? '');
    const resolved = resolveWebsiteConfig(settings);
    configRef.current = resolved;
    setConfig(resolved);
  }, [settings]);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(''), 4000);
  };

  const persistWebsiteChanges = async (
    overrideConfig?: WebsiteConfig,
    overrideLogoUrl?: string,
    customSuccessMsg?: string
  ) => {
    const nextConfig = overrideConfig ?? config;
    const nextLogo = overrideLogoUrl !== undefined ? overrideLogoUrl : logoUrl;
    const patch: Partial<CollegeSettings> = {
      collegeName: collegeName.trim() || settings.collegeName,
      collegeSubtitle: collegeSubtitle.trim(),
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      eiinCode: eiinCode.trim(),
      principalName: principalName.trim(),
      logoUrl: nextLogo,
      websiteConfig: nextConfig,
    };

    setSaving(true);
    setSaveError('');
    setMissingColumnError(false);

    try {
      if (onSaveWebsiteSettings) {
        const res = await onSaveWebsiteSettings(patch);
        if (!res.ok) {
          setSaveError(res.error || 'Failed to save website changes to the database.');
          setMissingColumnError(Boolean(res.missingWebsiteColumn));
          return;
        }
        showToast(
          customSuccessMsg ||
            (res.syncedToSupabase
              ? 'Website banners & content saved to database and published.'
              : 'Website content & settings saved and published.')
        );
      } else {
        onUpdateSettings(patch);
        showToast(customSuccessMsg || 'Website content & settings saved and published.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAll = () => {
    void persistWebsiteChanges();
  };

  const handleUploadImage = async (
    file: File,
    maxDimension: number,
    preserveTransparency: boolean,
    onDone: (dataUrl: string) => void
  ) => {
    setUploadError('');
    try {
      const dataUrl = await resizeImageFile(file, maxDimension, preserveTransparency);
      onDone(dataUrl);
    } catch {
      setUploadError('Unable to process image file. Please select a valid PNG or JPG image.');
    }
  };

  // Hero Slide Handlers (auto-persist banner image updates to database)
  const addHeroSlide = () => {
    const newSlide: WebsiteHeroSlide = {
      id: generateId('slide'),
      titleEn: 'New Campus Banner',
      titleBn: 'নতুন ক্যাম্পাস ব্যানার',
      badgeEn: 'Excellence in Education',
      badgeBn: 'শিক্ষায় উৎকর্ষের ধারাবাহিকতা',
      imageUrl: '',
    };
    setConfig((prev) => ({ ...prev, heroSlides: [...prev.heroSlides, newSlide] }));
  };

  const updateHeroSlide = (
    id: string,
    patch: Partial<WebsiteHeroSlide>,
    autoSaveMsg?: string
  ) => {
    const latest = configRef.current;
    const nextConfig: WebsiteConfig = {
      ...latest,
      heroSlides: latest.heroSlides.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    };
    configRef.current = nextConfig;
    setConfig(nextConfig);
    if (autoSaveMsg) {
      void persistWebsiteChanges(nextConfig, undefined, autoSaveMsg);
    }
  };

  const deleteHeroSlide = (id: string) => {
    const latest = configRef.current;
    const nextConfig: WebsiteConfig = {
      ...latest,
      heroSlides: latest.heroSlides.filter((s) => s.id !== id),
    };
    configRef.current = nextConfig;
    setConfig(nextConfig);
    void persistWebsiteChanges(nextConfig, undefined, 'Hero slide removed and saved to database.');
  };

  // Notice Handlers
  const addNoticeItem = () => {
    const item: WebsiteNoticeItem = {
      id: generateId('wn'),
      titleEn: 'New Official Notice',
      titleBn: 'নতুন অফিসিয়াল নোটিশ',
      detailsEn: 'Enter complete notice details here.',
      detailsBn: 'এখানে নোটিশের বিস্তারিত লিখুন।',
      date: new Date().toISOString().slice(0, 10),
      category: 'Notice',
      isTicker: true,
      isActive: true,
      imageUrl: '',
    };
    setConfig((prev) => ({ ...prev, notices: [item, ...prev.notices] }));
  };

  const updateNoticeItem = (id: string, patch: Partial<WebsiteNoticeItem>) => {
    setConfig((prev) => ({
      ...prev,
      notices: prev.notices.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
  };

  const deleteNoticeItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      notices: prev.notices.filter((n) => n.id !== id),
    }));
  };

  // Governing Body Handlers
  const addGoverningMember = () => {
    const member: WebsiteGoverningMember = {
      id: generateId('gov'),
      nameEn: 'Member Name',
      nameBn: 'সদস্যের নাম',
      roleEn: 'Member, Governing Body',
      roleBn: 'সদস্য, গভর্নিং বডি',
      photoUrl: '',
    };
    setConfig((prev) => ({
      ...prev,
      governingBody: [...(prev.governingBody ?? []), member],
    }));
  };

  const updateGoverningMember = (id: string, patch: Partial<WebsiteGoverningMember>) => {
    setConfig((prev) => ({
      ...prev,
      governingBody: (prev.governingBody ?? []).map((m) =>
        m.id === id ? { ...m, ...patch } : m
      ),
    }));
  };

  const deleteGoverningMember = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      governingBody: (prev.governingBody ?? []).filter((m) => m.id !== id),
    }));
  };

  // Academic Card Handlers
  const addAcademicCard = () => {
    const card: WebsiteAcademicCard = {
      id: generateId('acad'),
      titleEn: 'New Department / Program',
      titleBn: 'নতুন বিভাগ / প্রোগ্রাম',
      descriptionEn: 'Describe courses, labs, and highlights.',
      descriptionBn: 'বিভাগের পাঠ্যক্রম ও বৈশিষ্ট্য লিখুন।',
    };
    setConfig((prev) => ({ ...prev, academicCards: [...prev.academicCards, card] }));
  };

  const updateAcademicCard = (id: string, patch: Partial<WebsiteAcademicCard>) => {
    setConfig((prev) => ({
      ...prev,
      academicCards: prev.academicCards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    }));
  };

  const deleteAcademicCard = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      academicCards: prev.academicCards.filter((c) => c.id !== id),
    }));
  };

  // Academic Downloads Handlers
  const addDownloadItem = () => {
    const dl: WebsiteDownloadItem = {
      id: generateId('dl'),
      titleEn: 'New Syllabus / Routine',
      titleBn: 'নতুন সিলেবাস / রুটিন',
      category: 'Syllabus',
      descriptionEn: 'Short summary for students and parents.',
      descriptionBn: 'শিক্ষার্থী ও অভিভাবকদের জন্য সংক্ষিপ্ত বিবরণ।',
      fileUrl: '',
    };
    setConfig((prev) => ({
      ...prev,
      downloads: [...(prev.downloads ?? []), dl],
    }));
  };

  const updateDownloadItem = (id: string, patch: Partial<WebsiteDownloadItem>) => {
    setConfig((prev) => ({
      ...prev,
      downloads: (prev.downloads ?? []).map((d) => (d.id === id ? { ...d, ...patch } : d)),
    }));
  };

  const deleteDownloadItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      downloads: (prev.downloads ?? []).filter((d) => d.id !== id),
    }));
  };

  // Gallery Handlers
  const handleAddGalleryPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError('');
    const items: WebsiteGalleryItem[] = [];
    for (const file of Array.from(files).slice(0, 8)) {
      try {
        const dataUrl = await resizeImageFile(file, 720, false);
        items.push({
          id: generateId('gal'),
          captionEn: file.name.replace(/\.[^.]+$/, ''),
          captionBn: file.name.replace(/\.[^.]+$/, ''),
          imageUrl: dataUrl,
        });
      } catch {
        setUploadError('One or more selected gallery images could not be read.');
      }
    }
    if (items.length > 0) {
      setConfig((prev) => ({ ...prev, gallery: [...items, ...prev.gallery] }));
    }
  };

  const updateGalleryItem = (id: string, patch: Partial<WebsiteGalleryItem>) => {
    setConfig((prev) => ({
      ...prev,
      gallery: prev.gallery.map((g) => (g.id === id ? { ...g, ...patch } : g)),
    }));
  };

  const deleteGalleryItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      gallery: prev.gallery.filter((g) => g.id !== id),
    }));
  };

  // Video Handlers
  const addVideoItem = () => {
    const vid: WebsiteVideoItem = {
      id: generateId('vid'),
      titleEn: 'Campus Event Video',
      titleBn: 'ক্যাম্পাস অনুষ্ঠানের ভিডিও',
      videoUrl: '',
      date: new Date().toISOString().slice(0, 10),
    };
    setConfig((prev) => ({
      ...prev,
      videos: [vid, ...(prev.videos ?? [])],
    }));
  };

  const updateVideoItem = (id: string, patch: Partial<WebsiteVideoItem>) => {
    setConfig((prev) => ({
      ...prev,
      videos: (prev.videos ?? []).map((v) => (v.id === id ? { ...v, ...patch } : v)),
    }));
  };

  const deleteVideoItem = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      videos: (prev.videos ?? []).filter((v) => v.id !== id),
    }));
  };

  // Inquiries Handlers
  const markInquiryReviewed = (id: string) => {
    const nextConfig: WebsiteConfig = {
      ...config,
      inquiries: (config.inquiries ?? []).map((inq) =>
        inq.id === id ? { ...inq, status: 'reviewed' as const } : inq
      ),
    };
    setConfig(nextConfig);
    onUpdateSettings({ websiteConfig: nextConfig });
  };

  const deleteInquiry = (id: string) => {
    const nextConfig: WebsiteConfig = {
      ...config,
      inquiries: (config.inquiries ?? []).filter((inq) => inq.id !== id),
    };
    setConfig(nextConfig);
    onUpdateSettings({ websiteConfig: nextConfig });
  };

  const newInquiriesCount = (config.inquiries ?? []).filter((i) => i.status === 'new').length;

  const draftSettings: CollegeSettings = {
    ...settings,
    collegeName,
    collegeSubtitle,
    address,
    phone,
    email,
    eiinCode,
    principalName,
    logoUrl,
    websiteConfig: config,
  };

  if (previewOpen) {
    return (
      <div className="fixed inset-0 z-50 overflow-y-auto bg-white">
        <PublicWebsiteView
          settings={draftSettings}
          publicNotices={notices}
          publicData={publicData}
          previewMode
          onExitPreview={() => setPreviewOpen(false)}
          onSelectLogin={() => setPreviewOpen(false)}
        />
      </div>
    );
  }

  const tabs: { id: EditorTab; label: string; icon: typeof Sliders; badge?: number }[] = [
    { id: 'general', label: 'Header & Theme', icon: Sliders },
    { id: 'hero', label: 'Hero Banners', icon: ImageIcon },
    { id: 'notices', label: 'Notices & Ticker', icon: Megaphone },
    { id: 'about', label: 'About, Chairman & Principal', icon: UserCheck },
    { id: 'academic', label: 'Academic, Calendar & Dress', icon: BookOpen },
    { id: 'gallery', label: 'Photos & Videos', icon: Video },
    { id: 'admission', label: 'Admission & Footer', icon: Phone },
    {
      id: 'inquiries',
      label: 'Admission Inquiries',
      icon: Inbox,
      badge: newInquiriesCount > 0 ? newInquiriesCount : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <Globe className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Website Control
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
              Control every dynamic section of the public website—banners, notices, Chairman & Principal messages, governing body, media, and online admission inquiries.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 cursor-pointer"
          >
            <Eye className="h-4 w-4 text-blue-600" />
            Live Preview Website
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={saving}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? 'Saving to Database...' : 'Save Website Changes'}
          </button>
        </div>
      </div>

      {savedToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{savedToast}</span>
        </div>
      )}

      {saveError && (
        <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <div className="flex items-start gap-2 font-semibold">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{saveError}</span>
          </div>
          {missingColumnError && (
            <div className="rounded-lg border border-rose-200 bg-white p-3 font-mono text-[11px] text-slate-800 select-all">
              ALTER TABLE public.college_settings ADD COLUMN IF NOT EXISTS website_config_json JSONB NOT NULL DEFAULT &apos;&#123;&#125;&apos;::JSONB;
            </div>
          )}
        </div>
      )}

      {uploadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {uploadError}
        </div>
      )}

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`font-mono text-[11px] font-bold tabular-nums ${
                    active ? 'text-amber-200' : 'text-rose-600'
                  }`}
                >
                  ({tab.badge})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GENERAL & HEADER */}
      {activeTab === 'general' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Institution Identity & Top Bar
            </h2>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Institution Name
              </label>
              <input
                type="text"
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Address / Location Line
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. Savar, Dhaka-1342"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  School Code
                </label>
                <input
                  type="text"
                  value={config.schoolCode ?? ''}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, schoolCode: e.target.value }))
                  }
                  placeholder="1550"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  College Code
                </label>
                <input
                  type="text"
                  value={config.collegeCode ?? ''}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, collegeCode: e.target.value }))
                  }
                  placeholder="1925"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  EIIN Code
                </label>
                <input
                  type="text"
                  value={eiinCode}
                  onChange={(e) => setEiinCode(e.target.value)}
                  placeholder="108460"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Est. Year
                </label>
                <input
                  type="text"
                  value={config.establishedYear ?? ''}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, establishedYear: e.target.value }))
                  }
                  placeholder="1972"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Contact Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Website Display, Language & Theme Color
            </h2>

            <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 cursor-pointer">
              <div>
                <p className="text-xs font-bold text-slate-900">
                  Show Public Website Before Login
                </p>
                <p className="text-[11px] text-slate-500">
                  Visitors open the institution homepage first with the 4-role Login dropdown.
                </p>
              </div>
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, enabled: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700"
              />
            </label>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Default Website Language
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, defaultLanguage: 'bn' }))}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                    config.defaultLanguage === 'bn'
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  বাংলা (Bangla Default)
                </button>
                <button
                  type="button"
                  onClick={() => setConfig((p) => ({ ...p, defaultLanguage: 'en' }))}
                  className={`rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                    config.defaultLanguage === 'en'
                      ? 'border-blue-600 bg-blue-50 text-blue-800'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  English Default
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Header & Accent Theme Color
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.color}
                    type="button"
                    onClick={() =>
                      setConfig((p) => ({ ...p, themeColor: preset.color }))
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      config.themeColor === preset.color
                        ? 'border-slate-900 bg-slate-100 text-slate-900'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <span
                      style={{ backgroundColor: preset.color }}
                      className="h-3.5 w-3.5 rounded-full"
                    />
                    {preset.label}
                  </button>
                ))}
                <input
                  type="color"
                  value={config.themeColor}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, themeColor: e.target.value }))
                  }
                  aria-label="Custom theme color"
                  className="h-8 w-10 cursor-pointer rounded border border-slate-200"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Institution Logo
              </label>
              <div className="flex items-center gap-4">
                <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt="Institution Logo"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <ImageIcon className="h-6 w-6 text-slate-300" />
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Logo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadImage(file, 260, true, setLogoUrl);
                        }
                      }}
                    />
                  </label>
                  {logoUrl && (
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Campus Stats Counter Bar (4 Boxes) */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Campus Stats Counter Strip (4 Boxes)
              </h2>
              <p className="text-xs text-slate-500">
                Customize the 4 stat boxes shown on the homepage &amp; About page. Leave Value blank on Students, Faculty, or Classes to auto-display live database counts.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {/* Box 1: Active Students */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-blue-800">Box 1: Students</p>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (English)
                  </label>
                  <input
                    type="text"
                    value={config.statStudentsLabelEn ?? 'Active Students'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statStudentsLabelEn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={config.statStudentsLabelBn ?? 'অধ্যয়নরত শিক্ষার্থী'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statStudentsLabelBn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Display Value (e.g. 1500+)
                  </label>
                  <input
                    type="text"
                    value={config.statStudentsValue ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statStudentsValue: e.target.value }))
                    }
                    placeholder="Auto from database"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Box 2: Experienced Faculty */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-blue-800">Box 2: Faculty</p>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (English)
                  </label>
                  <input
                    type="text"
                    value={config.statTeachersLabelEn ?? 'Experienced Faculty'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statTeachersLabelEn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={config.statTeachersLabelBn ?? 'অভিজ্ঞ শিক্ষকমণ্ডলী'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statTeachersLabelBn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Display Value (e.g. 45+)
                  </label>
                  <input
                    type="text"
                    value={config.statTeachersValue ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statTeachersValue: e.target.value }))
                    }
                    placeholder="Auto from database"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Box 3: Classes & Programs */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-blue-800">Box 3: Classes &amp; Programs</p>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (English)
                  </label>
                  <input
                    type="text"
                    value={config.statClassesLabelEn ?? 'Classes & Programs'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statClassesLabelEn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={config.statClassesLabelBn ?? 'শ্রেণি ও বিভাগ'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statClassesLabelBn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Display Value (e.g. 12)
                  </label>
                  <input
                    type="text"
                    value={config.statClassesValue ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statClassesValue: e.target.value }))
                    }
                    placeholder="Auto from database"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              {/* Box 4: Established Heritage */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                <p className="text-xs font-bold text-blue-800">Box 4: Established Year</p>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (English)
                  </label>
                  <input
                    type="text"
                    value={config.statEstablishedLabelEn ?? 'Established Heritage'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statEstablishedLabelEn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Label (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={config.statEstablishedLabelBn ?? 'প্রতিষ্ঠাকাল'}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statEstablishedLabelBn: e.target.value }))
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Display Value (e.g. 1972)
                  </label>
                  <input
                    type="text"
                    value={config.statEstablishedValue ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, statEstablishedValue: e.target.value }))
                    }
                    placeholder={config.establishedYear || '1972'}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HERO BANNERS */}
      {activeTab === 'hero' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Hero Banner Slides ({config.heroSlides.length})
              </h2>
              <p className="text-xs text-slate-500">
                Upload wide campus photos and customize the floating bottom-left tagline badge.
              </p>
            </div>
            <button
              type="button"
              onClick={addHeroSlide}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Slide
            </button>
          </div>

          {config.heroSlides.map((slide, idx) => (
            <div
              key={slide.id}
              className="grid grid-cols-1 gap-5 rounded-2xl border border-slate-200 bg-white p-5 lg:grid-cols-12 shadow-xs"
            >
              <div className="lg:col-span-5">
                <div className="relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                  {slide.imageUrl ? (
                    <img
                      src={slide.imageUrl}
                      alt={slide.titleEn}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4 text-slate-400">
                      <ImageIcon className="mx-auto h-8 w-8" />
                      <p className="mt-1 text-xs font-medium">
                        No banner photo uploaded (uses campus gradient)
                      </p>
                    </div>
                  )}
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          void handleUploadImage(file, 1024, false, (url) =>
                            updateHeroSlide(
                              slide.id,
                              { imageUrl: url },
                              'Hero banner uploaded and saved to database.'
                            )
                          );
                        }
                      }}
                    />
                  </label>
                  {slide.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroSlide(
                          slide.id,
                          { imageUrl: '' },
                          'Hero banner photo cleared and saved.'
                        )
                      }
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Clear Photo
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-700">Slide {idx + 1}</span>
                  {config.heroSlides.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteHeroSlide(slide.id)}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Slide Title (English)
                    </label>
                    <input
                      type="text"
                      value={slide.titleEn}
                      onChange={(e) =>
                        updateHeroSlide(slide.id, { titleEn: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Slide Title (বাংলা)
                    </label>
                    <input
                      type="text"
                      value={slide.titleBn}
                      onChange={(e) =>
                        updateHeroSlide(slide.id, { titleBn: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Floating Tagline Pill (English)
                    </label>
                    <input
                      type="text"
                      value={slide.badgeEn}
                      onChange={(e) =>
                        updateHeroSlide(slide.id, { badgeEn: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Floating Tagline Pill (বাংলা)
                    </label>
                    <input
                      type="text"
                      value={slide.badgeBn}
                      onChange={(e) =>
                        updateHeroSlide(slide.id, { badgeBn: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: NOTICES & TICKER */}
      {activeTab === 'notices' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Website Notice Board & Scrolling Ticker ({config.notices.length})
              </h2>
              <p className="text-xs text-slate-500">
                Manage notices shown on the public ticker and filterable Notice Board.
              </p>
            </div>
            <button
              type="button"
              onClick={addNoticeItem}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Website Notice
            </button>
          </div>

          {config.notices.map((notice) => (
            <div
              key={notice.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 shadow-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="date"
                    value={notice.date}
                    onChange={(e) =>
                      updateNoticeItem(notice.id, { date: e.target.value })
                    }
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs"
                  />
                  <select
                    value={notice.category}
                    onChange={(e) =>
                      updateNoticeItem(notice.id, {
                        category: e.target.value as WebsiteNoticeItem['category'],
                      })
                    }
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="Notice">Notice</option>
                    <option value="Admission">Admission</option>
                    <option value="Exam">Exam</option>
                    <option value="Event">Event</option>
                    <option value="Recruitment">Recruitment</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notice.isTicker}
                      onChange={(e) =>
                        updateNoticeItem(notice.id, { isTicker: e.target.checked })
                      }
                    />
                    Show in Ticker
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notice.isActive}
                      onChange={(e) =>
                        updateNoticeItem(notice.id, { isActive: e.target.checked })
                      }
                    />
                    Active
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => deleteNoticeItem(notice.id)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={notice.titleEn}
                  onChange={(e) =>
                    updateNoticeItem(notice.id, { titleEn: e.target.value })
                  }
                  placeholder="Title (English)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={notice.titleBn}
                  onChange={(e) =>
                    updateNoticeItem(notice.id, { titleBn: e.target.value })
                  }
                  placeholder="Title (বাংলা)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={notice.detailsEn}
                  onChange={(e) =>
                    updateNoticeItem(notice.id, { detailsEn: e.target.value })
                  }
                  placeholder="Details (English)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={notice.detailsBn}
                  onChange={(e) =>
                    updateNoticeItem(notice.id, { detailsBn: e.target.value })
                  }
                  placeholder="বিস্তারিত (বাংলা)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  {notice.imageUrl ? 'Replace Notice Image' : 'Attach Notice Image'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleUploadImage(file, 800, false, (url) =>
                          updateNoticeItem(notice.id, { imageUrl: url })
                        );
                      }
                    }}
                  />
                </label>
                {notice.imageUrl && (
                  <>
                    <img
                      src={notice.imageUrl}
                      alt="Notice attachment"
                      className="h-10 w-16 rounded border border-slate-200 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => updateNoticeItem(notice.id, { imageUrl: '' })}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove Image
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 4: ABOUT, CHAIRMAN, PRINCIPAL & GOVERNING BODY */}
      {activeTab === 'about' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* About & History & Mission */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="font-display text-base font-bold text-slate-900">
                About, History & Mission
              </h2>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={config.aboutTitleEn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, aboutTitleEn: e.target.value }))
                  }
                  placeholder="About Heading (English)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={config.aboutTitleBn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, aboutTitleBn: e.target.value }))
                  }
                  placeholder="About Heading (বাংলা)"
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <textarea
                rows={3}
                value={config.aboutBodyEn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, aboutBodyEn: e.target.value }))
                }
                placeholder="Overview Body (English)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={config.aboutBodyBn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, aboutBodyBn: e.target.value }))
                }
                placeholder="পরিচিতি বিবরণ (বাংলা)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />

              <textarea
                rows={2}
                value={config.historyEn ?? ''}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, historyEn: e.target.value }))
                }
                placeholder="History & Heritage (English)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={config.historyBn ?? ''}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, historyBn: e.target.value }))
                }
                placeholder="ইতিহাস ও ঐতিহ্য (বাংলা)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />

              <textarea
                rows={2}
                value={config.missionEn ?? ''}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, missionEn: e.target.value }))
                }
                placeholder="Mission & Vision (English)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={config.missionBn ?? ''}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, missionBn: e.target.value }))
                }
                placeholder="লক্ষ্য ও উদ্দেশ্য (বাংলা)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload About Campus Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        void handleUploadImage(file, 720, false, (url) =>
                          setConfig((p) => ({ ...p, aboutImageUrl: url }))
                        );
                      }
                    }}
                  />
                </label>
                {config.aboutImageUrl && (
                  <>
                    <img
                      src={config.aboutImageUrl}
                      alt="About campus"
                      className="h-12 w-20 rounded-lg border border-slate-200 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setConfig((p) => ({ ...p, aboutImageUrl: '' }))}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Chairman & Principal Messages */}
            <div className="space-y-6">
              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Chairman&apos;s Message & Photo
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={config.chairmanName ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, chairmanName: e.target.value }))
                    }
                    placeholder="Chairman Name"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={config.chairmanDesignationBn ?? ''}
                    onChange={(e) =>
                      setConfig((p) => ({
                        ...p,
                        chairmanDesignationBn: e.target.value,
                      }))
                    }
                    placeholder="পদবি (যেমন: চেয়ারম্যান, গভর্নিং বডি)"
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <textarea
                  rows={3}
                  value={config.chairmanMessageEn ?? ''}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, chairmanMessageEn: e.target.value }))
                  }
                  placeholder="Chairman Message (English)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <textarea
                  rows={3}
                  value={config.chairmanMessageBn ?? ''}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, chairmanMessageBn: e.target.value }))
                  }
                  placeholder="চেয়ারম্যানের বাণী (বাংলা)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Chairman Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadImage(file, 360, false, (url) =>
                            setConfig((p) => ({ ...p, chairmanPhotoUrl: url }))
                          );
                        }
                      }}
                    />
                  </label>
                  {config.chairmanPhotoUrl && (
                    <>
                      <img
                        src={config.chairmanPhotoUrl}
                        alt="Chairman"
                        className="h-12 w-10 rounded-lg border border-slate-200 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setConfig((p) => ({ ...p, chairmanPhotoUrl: '' }))
                        }
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Principal&apos;s Message & Photo
                </h2>
                <input
                  type="text"
                  value={principalName}
                  onChange={(e) => setPrincipalName(e.target.value)}
                  placeholder="Principal Name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
                <textarea
                  rows={3}
                  value={config.principalMessageEn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, principalMessageEn: e.target.value }))
                  }
                  placeholder="Principal Message (English)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <textarea
                  rows={3}
                  value={config.principalMessageBn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, principalMessageBn: e.target.value }))
                  }
                  placeholder="অধ্যক্ষের বাণী (বাংলা)"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    Upload Principal Photo
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleUploadImage(file, 360, false, (url) =>
                            setConfig((p) => ({ ...p, principalPhotoUrl: url }))
                          );
                        }
                      }}
                    />
                  </label>
                  {config.principalPhotoUrl && (
                    <>
                      <img
                        src={config.principalPhotoUrl}
                        alt="Principal"
                        className="h-12 w-10 rounded-lg border border-slate-200 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setConfig((p) => ({ ...p, principalPhotoUrl: '' }))
                        }
                        className="text-xs font-semibold text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Governing Body Members */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Governing Body Members ({config.governingBody?.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Add, edit, or remove governing body members shown on the homepage.
                </p>
              </div>
              <button
                type="button"
                onClick={addGoverningMember}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add Member
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(config.governingBody ?? []).map((member) => (
                <div
                  key={member.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700">
                      <Upload className="h-3 w-3" />
                      Photo
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            void handleUploadImage(file, 260, false, (url) =>
                              updateGoverningMember(member.id, { photoUrl: url })
                            );
                          }
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => deleteGoverningMember(member.id)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={member.nameEn}
                      onChange={(e) =>
                        updateGoverningMember(member.id, { nameEn: e.target.value })
                      }
                      placeholder="Name (English)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={member.nameBn}
                      onChange={(e) =>
                        updateGoverningMember(member.id, { nameBn: e.target.value })
                      }
                      placeholder="নাম (বাংলা)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={member.roleEn}
                      onChange={(e) =>
                        updateGoverningMember(member.id, { roleEn: e.target.value })
                      }
                      placeholder="Role (English)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={member.roleBn}
                      onChange={(e) =>
                        updateGoverningMember(member.id, { roleBn: e.target.value })
                      }
                      placeholder="পদবি (বাংলা)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: ACADEMIC, CALENDAR & DRESS CODE */}
      {activeTab === 'academic' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Academic Divisions / Cards ({config.academicCards.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Add, edit, or remove academic divisions displayed in the Academic tab.
                </p>
              </div>
              <button
                type="button"
                onClick={addAcademicCard}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add Division
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {config.academicCards.map((card) => (
                <div
                  key={card.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => deleteAcademicCard(card.id)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={card.titleEn}
                      onChange={(e) =>
                        updateAcademicCard(card.id, { titleEn: e.target.value })
                      }
                      placeholder="Title (English)"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    />
                    <input
                      type="text"
                      value={card.titleBn}
                      onChange={(e) =>
                        updateAcademicCard(card.id, { titleBn: e.target.value })
                      }
                      placeholder="Title (বাংলা)"
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={card.descriptionEn}
                    onChange={(e) =>
                      updateAcademicCard(card.id, { descriptionEn: e.target.value })
                    }
                    placeholder="Description (English)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={card.descriptionBn}
                    onChange={(e) =>
                      updateAcademicCard(card.id, { descriptionBn: e.target.value })
                    }
                    placeholder="Description (বাংলা)"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Syllabus & Academic Calendar Downloads */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Syllabus, Routine & Academic Calendar ({config.downloads?.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Publish syllabus, class routine, or PDF links in the Academic Downloads tab.
                </p>
              </div>
              <button
                type="button"
                onClick={addDownloadItem}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add Resource
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(config.downloads ?? []).map((dl) => (
                <div
                  key={dl.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <select
                      value={dl.category}
                      onChange={(e) =>
                        updateDownloadItem(dl.id, {
                          category: e.target.value as WebsiteDownloadItem['category'],
                        })
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                    >
                      <option value="Calendar">Calendar</option>
                      <option value="Syllabus">Syllabus</option>
                      <option value="Routine">Routine</option>
                      <option value="Form">Form</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => deleteDownloadItem(dl.id)}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      value={dl.titleEn}
                      onChange={(e) =>
                        updateDownloadItem(dl.id, { titleEn: e.target.value })
                      }
                      placeholder="Title (English)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={dl.titleBn}
                      onChange={(e) =>
                        updateDownloadItem(dl.id, { titleBn: e.target.value })
                      }
                      placeholder="শিরোনাম (বাংলা)"
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <input
                    type="url"
                    value={dl.fileUrl ?? ''}
                    onChange={(e) =>
                      updateDownloadItem(dl.id, { fileUrl: e.target.value })
                    }
                    placeholder="Optional Google Drive / PDF URL"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <textarea
                    rows={2}
                    value={dl.descriptionBn}
                    onChange={(e) =>
                      updateDownloadItem(dl.id, {
                        descriptionBn: e.target.value,
                        descriptionEn: e.target.value,
                      })
                    }
                    placeholder="Short Description"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
            <div className="flex items-center gap-2">
              <Shirt className="h-5 w-5 text-blue-700" />
              <h2 className="font-display text-base font-bold text-slate-900">
                Dress Code Rules
              </h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={config.dressCodeTitleEn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, dressCodeTitleEn: e.target.value }))
                }
                placeholder="Dress Code Title (English)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={config.dressCodeTitleBn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, dressCodeTitleBn: e.target.value }))
                }
                placeholder="Dress Code Title (বাংলা)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={config.dressCodeBodyEn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, dressCodeBodyEn: e.target.value }))
                }
                placeholder="Uniform rules in English"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <textarea
                rows={3}
                value={config.dressCodeBodyBn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, dressCodeBodyBn: e.target.value }))
                }
                placeholder="ইউনিফর্ম নিয়মাবলী (বাংলা)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PHOTOS & VIDEO GALLERY */}
      {activeTab === 'gallery' && (
        <div className="space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Campus Photo Gallery ({config.gallery.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Upload event, campus, and classroom photos and set captions.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800">
                <Upload className="h-4 w-4" />
                Upload Photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => void handleAddGalleryPhotos(e.target.files)}
                />
              </label>
            </div>

            {config.gallery.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <ImageIcon className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  No gallery photos uploaded yet
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {config.gallery.map((item) => (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
                  >
                    <div className="aspect-[4/3] w-full bg-slate-100">
                      <img
                        src={item.imageUrl}
                        alt={item.captionEn}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="space-y-2 p-4">
                      <input
                        type="text"
                        value={item.captionEn}
                        onChange={(e) =>
                          updateGalleryItem(item.id, { captionEn: e.target.value })
                        }
                        placeholder="Caption (English)"
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={item.captionBn}
                        onChange={(e) =>
                          updateGalleryItem(item.id, { captionBn: e.target.value })
                        }
                        placeholder="Caption (বাংলা)"
                        className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => deleteGalleryItem(item.id)}
                        className="inline-flex w-full items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Photo
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Video Gallery Manager */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Video Gallery ({config.videos?.length ?? 0})
                </h2>
                <p className="text-xs text-slate-500">
                  Add YouTube or campus event video links to play directly on the website.
                </p>
              </div>
              <button
                type="button"
                onClick={addVideoItem}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Add Video
              </button>
            </div>

            <div className="space-y-3">
              {(config.videos ?? []).map((vid) => (
                <div
                  key={vid.id}
                  className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-12 items-center"
                >
                  <input
                    type="text"
                    value={vid.titleEn}
                    onChange={(e) =>
                      updateVideoItem(vid.id, { titleEn: e.target.value })
                    }
                    placeholder="Video Title (English)"
                    className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={vid.titleBn}
                    onChange={(e) =>
                      updateVideoItem(vid.id, { titleBn: e.target.value })
                    }
                    placeholder="ভিডিও শিরোনাম (বাংলা)"
                    className="sm:col-span-3 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="url"
                    value={vid.videoUrl}
                    onChange={(e) =>
                      updateVideoItem(vid.id, { videoUrl: e.target.value })
                    }
                    placeholder="https://youtube.com/watch?v=..."
                    className="sm:col-span-5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => deleteVideoItem(vid.id)}
                    className="sm:col-span-1 inline-flex items-center justify-center rounded-lg p-2 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: ADMISSION & FOOTER */}
      {activeTab === 'admission' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Admission CTA Button & Circular Notice
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={config.admissionButtonLabelEn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    admissionButtonLabelEn: e.target.value,
                  }))
                }
                placeholder="Navbar Button (English)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={config.admissionButtonLabelBn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    admissionButtonLabelBn: e.target.value,
                  }))
                }
                placeholder="Navbar Button (বাংলা)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={config.admissionNoticeTitleEn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    admissionNoticeTitleEn: e.target.value,
                  }))
                }
                placeholder="Admission Notice Title (English)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={config.admissionNoticeTitleBn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    admissionNoticeTitleBn: e.target.value,
                  }))
                }
                placeholder="Admission Notice Title (বাংলা)"
                className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <textarea
              rows={4}
              value={config.admissionNoticeBodyEn}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  admissionNoticeBodyEn: e.target.value,
                }))
              }
              placeholder="Admission Circular Details (English)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <textarea
              rows={4}
              value={config.admissionNoticeBodyBn}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  admissionNoticeBodyBn: e.target.value,
                }))
              }
              placeholder="ভর্তি বিজ্ঞপ্তির বিস্তারিত (বাংলা)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Office Hours & Footer Text
            </h2>
            <input
              type="text"
              value={config.contactOfficeHoursEn}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  contactOfficeHoursEn: e.target.value,
                }))
              }
              placeholder="Office Hours (English)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={config.contactOfficeHoursBn}
              onChange={(e) =>
                setConfig((p) => ({
                  ...p,
                  contactOfficeHoursBn: e.target.value,
                }))
              }
              placeholder="অফিস সময় (বাংলা)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={config.footerNoteEn}
              onChange={(e) =>
                setConfig((p) => ({ ...p, footerNoteEn: e.target.value }))
              }
              placeholder="Footer Copyright (English)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={config.footerNoteBn}
              onChange={(e) =>
                setConfig((p) => ({ ...p, footerNoteBn: e.target.value }))
              }
              placeholder="ফুটার কপিরাইট (বাংলা)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>
      )}

      {/* TAB 8: ONLINE ADMISSION INQUIRIES */}
      {activeTab === 'inquiries' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Submitted Online Admission Inquiries ({config.inquiries?.length ?? 0})
            </h2>
            <p className="text-xs text-slate-500">
              Prospective student & guardian inquiries sent directly from the public website admission form.
            </p>
          </div>

          {!config.inquiries || config.inquiries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-xs text-slate-500">
              No online admission inquiries received yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {config.inquiries.map((inq) => (
                <div
                  key={inq.id}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-bold text-slate-900 text-sm">
                        {inq.studentName}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-blue-700">
                        Class: {inq.applyingClass}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span
                        className={`font-semibold ${
                          inq.status === 'new' ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {inq.status === 'new' ? 'New Inquiry' : 'Reviewed'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Guardian: {inq.guardianName} · Phone:{' '}
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {inq.phone}
                      </span>
                      {inq.previousSchool ? ` · Prev: ${inq.previousSchool}` : ''}
                    </p>
                    {inq.message && (
                      <p className="text-xs text-slate-500">{inq.message}</p>
                    )}
                    <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {inq.createdAt.slice(0, 16).replace('T', ' ')}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {inq.status === 'new' && (
                      <button
                        type="button"
                        onClick={() => markInquiryReviewed(inq.id)}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                      >
                        Mark Reviewed
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => deleteInquiry(inq.id)}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
