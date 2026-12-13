import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  Eye,
  Globe,
  Image as ImageIcon,
  Megaphone,
  Phone,
  Plus,
  Save,
  Shirt,
  Sliders,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  CollegeSettings,
  ScrollingNotice,
  WebsiteAcademicCard,
  WebsiteConfig,
  WebsiteGalleryItem,
  WebsiteHeroSlide,
  WebsiteNoticeItem,
} from '../types/college';
import { generateId, resizeImageFile } from '../utils/formatters';
import { resolveWebsiteConfig } from '../utils/websiteDefaults';
import { PublicWebsiteView } from './PublicWebsiteView';

interface WebsiteControlViewProps {
  settings: CollegeSettings;
  notices?: ScrollingNotice[];
  onUpdateSettings: (patch: Partial<CollegeSettings>) => void;
}

type EditorTab =
  | 'general'
  | 'hero'
  | 'notices'
  | 'about'
  | 'academic'
  | 'gallery'
  | 'admission';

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
  onUpdateSettings,
}: WebsiteControlViewProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>('general');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [savedToast, setSavedToast] = useState('');
  const [uploadError, setUploadError] = useState('');

  // Controlled local draft for General Institution fields + WebsiteConfig
  const [collegeName, setCollegeName] = useState(settings.collegeName);
  const [collegeSubtitle, setCollegeSubtitle] = useState(settings.collegeSubtitle);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [email, setEmail] = useState(settings.email ?? '');
  const [eiinCode, setEiinCode] = useState(settings.eiinCode ?? '');
  const [principalName, setPrincipalName] = useState(settings.principalName ?? '');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl ?? '');
  const [config, setConfig] = useState<WebsiteConfig>(() => resolveWebsiteConfig(settings));

  useEffect(() => {
    setCollegeName(settings.collegeName);
    setCollegeSubtitle(settings.collegeSubtitle);
    setAddress(settings.address);
    setPhone(settings.phone);
    setEmail(settings.email ?? '');
    setEiinCode(settings.eiinCode ?? '');
    setPrincipalName(settings.principalName ?? '');
    setLogoUrl(settings.logoUrl ?? '');
    setConfig(resolveWebsiteConfig(settings));
  }, [settings]);

  const showToast = (msg: string) => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast(''), 3500);
  };

  const handleSaveAll = () => {
    onUpdateSettings({
      collegeName: collegeName.trim() || settings.collegeName,
      collegeSubtitle: collegeSubtitle.trim(),
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      eiinCode: eiinCode.trim(),
      principalName: principalName.trim(),
      logoUrl,
      websiteConfig: config,
    });
    showToast('Website content & settings saved and published.');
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

  // Hero Slide Handlers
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

  const updateHeroSlide = (id: string, patch: Partial<WebsiteHeroSlide>) => {
    setConfig((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const deleteHeroSlide = (id: string) => {
    setConfig((prev) => ({
      ...prev,
      heroSlides: prev.heroSlides.filter((s) => s.id !== id),
    }));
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
          previewMode
          onExitPreview={() => setPreviewOpen(false)}
          onSelectLogin={() => setPreviewOpen(false)}
        />
      </div>
    );
  }

  const tabs: { id: EditorTab; label: string; icon: typeof Sliders }[] = [
    { id: 'general', label: 'Header & Theme', icon: Sliders },
    { id: 'hero', label: 'Hero Banners', icon: ImageIcon },
    { id: 'notices', label: 'Notices & Ticker', icon: Megaphone },
    { id: 'about', label: 'About & Principal', icon: UserCheck },
    { id: 'academic', label: 'Academic & Dress Code', icon: BookOpen },
    { id: 'gallery', label: 'Photo Gallery', icon: ImageIcon },
    { id: 'admission', label: 'Admission & Footer', icon: Phone },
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
              Add, edit, or remove public website banners, notices, photos, text, admission circular, and gallery.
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
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-blue-800 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            Save Website Changes
          </button>
        </div>
      </div>

      {savedToast && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <Check className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{savedToast}</span>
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
              {tab.label}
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

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                  placeholder="e.g. 1550"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                  placeholder="e.g. 1925"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                  placeholder="e.g. 108460"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                  placeholder="info@college.edu"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                  placeholder="017XXXXXXXX"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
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
                Upload wide campus photos and customize the bottom-left tagline badge.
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
                        if (file) {
                          void handleUploadImage(file, 1024, false, (url) =>
                            updateHeroSlide(slide.id, { imageUrl: url })
                          );
                        }
                      }}
                    />
                  </label>
                  {slide.imageUrl && (
                    <button
                      type="button"
                      onClick={() => updateHeroSlide(slide.id, { imageUrl: '' })}
                      className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Clear Photo
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-700">
                    Slide {idx + 1}
                  </span>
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
                Manage notices shown on the public scrolling bar and Notice Board panel (with optional notice attachment image).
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
                    Show in Scrolling Ticker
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
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Notice Title (English)
                  </label>
                  <input
                    type="text"
                    value={notice.titleEn}
                    onChange={(e) =>
                      updateNoticeItem(notice.id, { titleEn: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Notice Title (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={notice.titleBn}
                    onChange={(e) =>
                      updateNoticeItem(notice.id, { titleBn: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Details (English)
                  </label>
                  <textarea
                    rows={3}
                    value={notice.detailsEn}
                    onChange={(e) =>
                      updateNoticeItem(notice.id, { detailsEn: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Full Details (বাংলা)
                  </label>
                  <textarea
                    rows={3}
                    value={notice.detailsBn}
                    onChange={(e) =>
                      updateNoticeItem(notice.id, { detailsBn: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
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

      {/* TAB 4: ABOUT & PRINCIPAL */}
      {activeTab === 'about' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              About Institution Section
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  About Heading (English)
                </label>
                <input
                  type="text"
                  value={config.aboutTitleEn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, aboutTitleEn: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  About Heading (বাংলা)
                </label>
                <input
                  type="text"
                  value={config.aboutTitleBn}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, aboutTitleBn: e.target.value }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                About Description (English)
              </label>
              <textarea
                rows={4}
                value={config.aboutBodyEn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, aboutBodyEn: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                About Description (বাংলা)
              </label>
              <textarea
                rows={4}
                value={config.aboutBodyBn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, aboutBodyBn: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                About Section Photo (Optional)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Upload Campus Photo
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
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Principal&apos;s Message & Photo
            </h2>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Principal Name
              </label>
              <input
                type="text"
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="e.g. Prof. Md. Abdul Karim"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Heading (English)
                </label>
                <input
                  type="text"
                  value={config.principalMessageTitleEn}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      principalMessageTitleEn: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Heading (বাংলা)
                </label>
                <input
                  type="text"
                  value={config.principalMessageTitleBn}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      principalMessageTitleBn: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Message Body (English)
              </label>
              <textarea
                rows={4}
                value={config.principalMessageEn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, principalMessageEn: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Message Body (বাংলা)
              </label>
              <textarea
                rows={4}
                value={config.principalMessageBn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, principalMessageBn: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Principal Photo
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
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
                      className="h-14 w-12 rounded-lg border border-slate-200 object-cover"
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
      )}

      {/* TAB 5: ACADEMIC & DRESS CODE */}
      {activeTab === 'academic' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Academic Divisions / Cards ({config.academicCards.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Add, edit, or delete academic divisions displayed on the homepage.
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

      {/* TAB 6: PHOTO GALLERY */}
      {activeTab === 'gallery' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Campus Photo Gallery ({config.gallery.length})
              </h2>
              <p className="text-xs text-slate-500">
                Upload event, campus, and classroom photos and set bilingual captions.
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
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <ImageIcon className="mx-auto h-10 w-10 text-slate-300" />
              <p className="mt-2 text-sm font-semibold text-slate-700">
                No gallery photos uploaded yet
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Click &ldquo;Upload Photos&rdquo; above to add pictures to your homepage gallery.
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
      )}

      {/* TAB 7: ADMISSION & FOOTER */}
      {activeTab === 'admission' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Admission CTA Button & Circular Notice
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Navbar Button Text (English)
                </label>
                <input
                  type="text"
                  value={config.admissionButtonLabelEn}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      admissionButtonLabelEn: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Navbar Button Text (বাংলা)
                </label>
                <input
                  type="text"
                  value={config.admissionButtonLabelBn}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      admissionButtonLabelBn: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Admission Notice Title (English)
                </label>
                <input
                  type="text"
                  value={config.admissionNoticeTitleEn}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      admissionNoticeTitleEn: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Admission Notice Title (বাংলা)
                </label>
                <input
                  type="text"
                  value={config.admissionNoticeTitleBn}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      admissionNoticeTitleBn: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Admission Circular Details (English)
              </label>
              <textarea
                rows={4}
                value={config.admissionNoticeBodyEn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    admissionNoticeBodyEn: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Admission Circular Details (বাংলা)
              </label>
              <textarea
                rows={4}
                value={config.admissionNoticeBodyBn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    admissionNoticeBodyBn: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="font-display text-base font-bold text-slate-900">
              Office Hours & Footer Text
            </h2>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Office Hours (English)
              </label>
              <input
                type="text"
                value={config.contactOfficeHoursEn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    contactOfficeHoursEn: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Office Hours (বাংলা)
              </label>
              <input
                type="text"
                value={config.contactOfficeHoursBn}
                onChange={(e) =>
                  setConfig((p) => ({
                    ...p,
                    contactOfficeHoursBn: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Footer Copyright Text (English)
              </label>
              <input
                type="text"
                value={config.footerNoteEn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, footerNoteEn: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Footer Copyright Text (বাংলা)
              </label>
              <input
                type="text"
                value={config.footerNoteBn}
                onChange={(e) =>
                  setConfig((p) => ({ ...p, footerNoteBn: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
