import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  FileSpreadsheet,
  History,
  Loader2,
  MessageSquare,
  Printer,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Search,
  Send,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  IssuedCertificateRecord,
  Student,
  StudentCertificateType,
} from '../types/college';
import { formatMoney } from '../utils/formatters';
import {
  emitAppToast,
  formatBdDateTime,
  formatCurrentTime12h,
  getBdTodayIsoDate,
  getStudentPreferredPhone,
} from '../utils/smsService';

interface CertificatesViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  settings: CollegeSettings;
  authToken?: string;
  getStudentFinancials: (studentId: string) => { totalDue: number };
  onUpdateStudent?: (id: string, patch: Partial<Student>) => void;
}

type CertificateLang = 'bn' | 'en';
type SubTab = 'create' | 'history';

const CONDUCT_PRESETS: Record<CertificateLang, string[]> = {
  bn: ['উত্তম', 'খুবই ভালো', 'ভালো', 'সন্তোষজনক'],
  en: ['Excellent', 'Very Good', 'Good', 'Satisfactory'],
};

const TC_REASON_PRESETS: Record<CertificateLang, string[]> = {
  bn: [
    'অভিভাবকের আবেদনে',
    'অন্য প্রতিষ্ঠানে ভর্তির জন্য',
    'পিতা/মাতার বদলিজনিত কারণে',
    'শিক্ষাক্রম সম্পন্ন করায়',
  ],
  en: [
    "Guardian's Request",
    'Transfer to Another Institution',
    'Relocation / Parent Transfer',
    'Completion of Course / Session',
  ],
};

function formatDisplayDate(iso?: string, lang: CertificateLang = 'en'): string {
  if (!iso) return '—';
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const [, y, m, d] = match;
  if (lang === 'bn') {
    return `${toBanglaDigits(d)}/${toBanglaDigits(m)}/${toBanglaDigits(y)}`;
  }
  return `${d}/${m}/${y}`;
}

function toBanglaDigits(value: string | number): string {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(value).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

function buildNextSerial(
  type: StudentCertificateType,
  existing: IssuedCertificateRecord[]
): string {
  const year = getBdTodayIsoDate().slice(0, 4);
  const prefix = type === 'tc' ? `TC-${year}-` : `PP-${year}-`;
  let maxSeq = 0;
  for (const cert of existing) {
    if (cert.serialNo.startsWith(prefix)) {
      const num = parseInt(cert.serialNo.slice(prefix.length), 10);
      if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

interface DraftFields {
  type: StudentCertificateType;
  language: CertificateLang;
  serialNo: string;
  issueDate: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  fatherName: string;
  motherName: string;
  className: string;
  section: string;
  rollNo: number;
  session: string;
  dateOfBirth: string;
  phone: string;
  conduct: string;
  academicResult: string;
  customBody: string;
  admissionDate: string;
  leavingDate: string;
  reasonForLeaving: string;
  duesStatus: string;
  promotionStatus: string;
  remarks: string;
}

function buildDefaultProttoyonBody(draft: DraftFields, schoolName: string): string {
  const rollText = draft.rollNo > 0 ? String(draft.rollNo) : '—';
  const sectionText = draft.section ? ` (${draft.section})` : '';
  const dobText = formatDisplayDate(draft.dateOfBirth, draft.language);
  if (draft.language === 'bn') {
    const resultSentence = draft.academicResult.trim()
      ? ` তিনি ${draft.academicResult.trim()} অর্জন করেছেন।`
      : '';
    return `এই মর্মে প্রত্যয়ন করা যাচ্ছে যে, ${draft.studentName || '....................'}, পিতা: ${draft.fatherName || '....................'}, মাতা: ${draft.motherName || '....................'}, অত্র ${schoolName} এর একজন নিয়মিত ও সুশৃঙ্খল শিক্ষার্থী। তিনি শ্রেণি: ${draft.className || '........'}${sectionText}, রোল নং: ${toBanglaDigits(rollText)}, আইডি নং: ${draft.studentCode || '........'}, শিক্ষাবর্ষ: ${toBanglaDigits(draft.session || '........')} এ অধ্যয়নরত/অধ্যয়ন করেছেন। প্রতিষ্ঠানের নথিপত্র অনুযায়ী তাঁর জন্ম তারিখ ${dobText}।${resultSentence} আমার জানামতে তাঁর স্বভাব-চরিত্র ${draft.conduct || 'উত্তম'} এবং তিনি রাষ্ট্রবিরোধী বা শৃঙ্খলা ভঙ্গকারী কোনো কার্যকলাপে জড়িত নন। আমি তাঁর উজ্জ্বল ভবিষ্যৎ ও সর্বাঙ্গীণ মঙ্গল কামনা করি।`;
  }
  const resultSentence = draft.academicResult.trim()
    ? ` Academic performance/result: ${draft.academicResult.trim()}.`
    : '';
  return `This is to certify that ${draft.studentName || '....................'}, son/daughter of ${draft.fatherName || '....................'} and ${draft.motherName || '....................'}, is/was a bonafide and regular student of ${schoolName} in Class ${draft.className || '........'}${sectionText}, Roll No. ${rollText}, Student ID ${draft.studentCode || '........'}, Academic Session ${draft.session || '........'}. According to the institution's records, his/her date of birth is ${dobText}.${resultSentence} To the best of my knowledge, his/her moral character and conduct are ${draft.conduct || 'Excellent'}, and he/she bears no record of any activity subversive to discipline or the state. I wish him/her every success and a bright future.`;
}

function buildSmsPreview(draft: DraftFields, schoolName: string): string {
  const typeLabel =
    draft.type === 'tc' ? 'Transfer Certificate (TC)' : 'Prottoyon Potro (Testimonial)';
  const extra =
    draft.type === 'tc' && draft.leavingDate ? ` Leaving Date: ${draft.leavingDate}.` : '';
  const timeStr = formatCurrentTime12h();
  return `Dear Guardian, ${typeLabel} (Ref: ${draft.serialNo || '—'}) for ${draft.studentName || 'Student'} (ID: ${draft.studentCode || '—'}, Class: ${draft.className || '—'}${draft.section ? ` - ${draft.section}` : ''}, Roll: ${draft.rollNo || 0}) has been issued from ${schoolName} on ${draft.issueDate} at ${timeStr}.${extra} Please collect it from the office.`;
}

function CornerFlourish({
  className,
  color,
}: {
  className: string;
  color: string;
}) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M2 2H46C34 4 24 10 18 18C10 24 4 34 2 46V2Z" fill={color} fillOpacity="0.12" />
      <path d="M4 4H42" stroke={color} strokeWidth="1.5" />
      <path d="M4 4V42" stroke={color} strokeWidth="1.5" />
      <path
        d="M10 10C18 10 22 14 22 22C14 22 10 18 10 10Z"
        stroke={color}
        strokeWidth="1.3"
        fill={color}
        fillOpacity="0.16"
      />
      <circle cx="10" cy="10" r="2.2" fill={color} />
      <path d="M24 10C30 10 35 12 39 16" stroke={color} strokeWidth="1" strokeLinecap="round" />
      <path d="M10 24C10 30 12 35 16 39" stroke={color} strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

function OfficialSeal({
  schoolName,
  eiinCode,
  accentHex,
  lang,
}: {
  schoolName: string;
  eiinCode?: string;
  accentHex: string;
  lang: CertificateLang;
}) {
  return (
    <div
      className="mx-auto flex h-24 w-24 flex-col items-center justify-center rounded-full border-2 border-dashed p-1.5 text-center select-none"
      style={{ borderColor: accentHex, color: accentHex, opacity: 0.72 }}
    >
      <div
        className="flex h-full w-full flex-col items-center justify-center rounded-full border px-1.5"
        style={{ borderColor: accentHex }}
      >
        <span className="text-[7px] font-bold uppercase tracking-[0.14em] leading-tight line-clamp-2">
          {schoolName.slice(0, 24)}
        </span>
        <span className="my-0.5 text-[8px] font-extrabold tracking-widest">
          {lang === 'bn' ? 'সিলমোহর' : 'SEAL'}
        </span>
        <span className="text-[7px] font-semibold tracking-wider">
          {eiinCode ? `EIIN: ${eiinCode}` : lang === 'bn' ? 'অফিসিয়াল' : 'OFFICIAL'}
        </span>
      </div>
    </div>
  );
}

export function CertificatesView({
  students,
  classes,
  classMap,
  settings,
  authToken,
  getStudentFinancials,
  onUpdateStudent,
}: CertificatesViewProps) {
  const [subTab, setSubTab] = useState<SubTab>('create');
  const [history, setHistory] = useState<IssuedCertificateRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [classFilter, setClassFilter] = useState<string>('all');
  const [studentSearch, setStudentSearch] = useState<string>('');
  const [showStudentOverrides, setShowStudentOverrides] = useState(false);

  const [sendSms, setSendSms] = useState(true);
  const [markInactiveOnTc, setMarkInactiveOnTc] = useState(false);
  const [bodyManuallyEdited, setBodyManuallyEdited] = useState(false);
  const [viewingSavedRecord, setViewingSavedRecord] = useState<IssuedCertificateRecord | null>(
    null
  );

  const [issuing, setIssuing] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [historySearch, setHistorySearch] = useState('');
  const [historyTypeFilter, setHistoryTypeFilter] = useState<'all' | StudentCertificateType>('all');

  const todayIso = useMemo(() => getBdTodayIsoDate(), []);

  const [draft, setDraft] = useState<DraftFields>(() => ({
    type: 'prottoyon',
    language: 'bn',
    serialNo: `PP-${todayIso.slice(0, 4)}-001`,
    issueDate: todayIso,
    studentId: '',
    studentCode: '',
    studentName: '',
    fatherName: '',
    motherName: '',
    className: '',
    section: '',
    rollNo: 0,
    session: todayIso.slice(0, 4),
    dateOfBirth: '',
    phone: '',
    conduct: CONDUCT_PRESETS.bn[0],
    academicResult: '',
    customBody: '',
    admissionDate: '',
    leavingDate: todayIso,
    reasonForLeaving: TC_REASON_PRESETS.bn[0],
    duesStatus: 'পরিশোধিত (বকেয়া নেই)',
    promotionStatus: 'নিয়মিতভাবে উত্তীর্ণ / অধ্যয়নরত',
    remarks: '',
  }));

  const authHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) h.Authorization = `Bearer ${authToken}`;
    return h;
  }, [authToken]);

  const fetchHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch('/api/admin/certificates', {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        ok?: boolean;
        certificates?: IssuedCertificateRecord[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Failed to load certificate history.');
      }
      const list = Array.isArray(json.certificates) ? json.certificates : [];
      setHistory(list);
      return list;
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Unable to load history.');
      return null;
    } finally {
      setHistoryLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void fetchHistory().then((list) => {
      if (list && !viewingSavedRecord) {
        setDraft((prev) => ({
          ...prev,
          serialNo: buildNextSerial(prev.type, list),
        }));
      }
    });
    // Only run on mount / auth token change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchHistory]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students
      .filter((s) => (classFilter === 'all' ? true : s.classId === classFilter))
      .filter((s) => {
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q) ||
          s.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.rollNo - b.rollNo || a.name.localeCompare(b.name));
  }, [students, classFilter, studentSearch]);

  const applyStudentToDraft = useCallback(
    (stu: Student, currentType?: StudentCertificateType, currentLang?: CertificateLang) => {
      const lang = currentLang ?? draft.language;
      const cls = classMap.get(stu.classId);
      const due = getStudentFinancials(stu.id).totalDue;
      const dueText =
        due > 0
          ? lang === 'bn'
            ? `বকেয়া রয়েছে: ${formatMoney(due)}`
            : `Due Pending: ${formatMoney(due)}`
          : lang === 'bn'
          ? 'সম্পূর্ণ পরিশোধিত (বকেয়া নেই)'
          : 'Cleared (No Dues)';
      const phone = getStudentPreferredPhone(stu);
      setViewingSavedRecord(null);
      setBodyManuallyEdited(false);
      setDraft((prev) => ({
        ...prev,
        type: currentType ?? prev.type,
        language: lang,
        serialNo: buildNextSerial(currentType ?? prev.type, history),
        studentId: stu.id,
        studentCode: stu.studentCode,
        studentName: stu.name,
        fatherName: stu.fatherName || '',
        motherName: stu.motherName || '',
        className: cls?.name || '',
        section: stu.section || '',
        rollNo: stu.rollNo || 0,
        session: stu.session || todayIso.slice(0, 4),
        dateOfBirth: stu.dateOfBirth || '',
        phone: phone || '',
        admissionDate: stu.admissionDate || '',
        duesStatus: dueText,
        customBody: '',
      }));
    },
    [classMap, draft.language, getStudentFinancials, history, todayIso]
  );

  const handleTypeChange = (nextType: StudentCertificateType) => {
    setViewingSavedRecord(null);
    setDraft((prev) => ({
      ...prev,
      type: nextType,
      serialNo: buildNextSerial(nextType, history),
    }));
  };

  const handleLanguageChange = (nextLang: CertificateLang) => {
    setViewingSavedRecord(null);
    setBodyManuallyEdited(false);
    setDraft((prev) => {
      let nextDue = prev.duesStatus;
      if (prev.studentId) {
        const due = getStudentFinancials(prev.studentId).totalDue;
        nextDue =
          due > 0
            ? nextLang === 'bn'
              ? `বকেয়া রয়েছে: ${formatMoney(due)}`
              : `Due Pending: ${formatMoney(due)}`
            : nextLang === 'bn'
            ? 'সম্পূর্ণ পরিশোধিত (বকেয়া নেই)'
            : 'Cleared (No Dues)';
      } else {
        nextDue =
          nextLang === 'bn' ? 'পরিশোধিত (বকেয়া নেই)' : 'Cleared (No Dues)';
      }
      return {
        ...prev,
        language: nextLang,
        conduct: CONDUCT_PRESETS[nextLang][0],
        reasonForLeaving: TC_REASON_PRESETS[nextLang][0],
        duesStatus: nextDue,
        promotionStatus:
          nextLang === 'bn'
            ? 'নিয়মিতভাবে উত্তীর্ণ / অধ্যয়নরত'
            : 'Satisfactory / Promoted',
        customBody: '',
      };
    });
  };

  // Live computed preview data (uses saved record when viewing from history)
  const activePreview: DraftFields = useMemo(() => {
    if (viewingSavedRecord) {
      return {
        type: viewingSavedRecord.type,
        language: viewingSavedRecord.language,
        serialNo: viewingSavedRecord.serialNo,
        issueDate: viewingSavedRecord.issueDate,
        studentId: viewingSavedRecord.studentId,
        studentCode: viewingSavedRecord.studentCode,
        studentName: viewingSavedRecord.studentName,
        fatherName: viewingSavedRecord.fatherName,
        motherName: viewingSavedRecord.motherName,
        className: viewingSavedRecord.className,
        section: viewingSavedRecord.section,
        rollNo: viewingSavedRecord.rollNo,
        session: viewingSavedRecord.session,
        dateOfBirth: viewingSavedRecord.dateOfBirth,
        phone: viewingSavedRecord.phone,
        conduct: viewingSavedRecord.conduct,
        academicResult: viewingSavedRecord.academicResult || '',
        customBody: viewingSavedRecord.customBody || '',
        admissionDate: viewingSavedRecord.admissionDate || '',
        leavingDate: viewingSavedRecord.leavingDate || '',
        reasonForLeaving: viewingSavedRecord.reasonForLeaving || '',
        duesStatus: viewingSavedRecord.duesStatus || '',
        promotionStatus: viewingSavedRecord.promotionStatus || '',
        remarks: viewingSavedRecord.remarks || '',
      };
    }
    return draft;
  }, [draft, viewingSavedRecord]);

  const effectiveProttoyonBody = useMemo(() => {
    if (viewingSavedRecord?.customBody) return viewingSavedRecord.customBody;
    if (bodyManuallyEdited && draft.customBody.trim()) return draft.customBody;
    return buildDefaultProttoyonBody(activePreview, settings.collegeName);
  }, [
    activePreview,
    bodyManuallyEdited,
    draft.customBody,
    settings.collegeName,
    viewingSavedRecord,
  ]);

  const smsPreviewText = useMemo(
    () => buildSmsPreview(draft, settings.collegeName),
    [draft, settings.collegeName]
  );

  const handlePrint = () => {
    document.body.classList.add('printing-certificate');
    const cleanup = () => {
      document.body.classList.remove('printing-certificate');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 80);
  };

  const handleIssue = async () => {
    if (!draft.studentName.trim()) {
      emitAppToast('Please select a student or enter Student Name first.', 'error');
      return;
    }
    if (!draft.serialNo.trim() || !draft.issueDate.trim()) {
      emitAppToast('Serial / Ref No and Issue Date are required.', 'error');
      return;
    }
    setIssuing(true);
    try {
      const payload = {
        ...draft,
        customBody:
          draft.type === 'prottoyon' ? effectiveProttoyonBody.trim() : undefined,
        sendSms,
      };
      const res = await fetch('/api/admin/certificates', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        certificate?: IssuedCertificateRecord;
        certificates?: IssuedCertificateRecord[];
        smsSent?: boolean;
        smsError?: string;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to issue certificate.');
      }

      const nextList = Array.isArray(json.certificates) ? json.certificates : history;
      setHistory(nextList);

      if (draft.type === 'tc' && markInactiveOnTc && draft.studentId && onUpdateStudent) {
        onUpdateStudent(draft.studentId, { status: 'inactive' });
      }

      const label =
        draft.type === 'tc' ? 'TC Paper (Transfer Certificate)' : 'Prottoyon Potro';
      if (sendSms) {
        if (json.smsSent) {
          emitAppToast(`${label} issued & SMS sent to ${draft.phone}!`, 'success');
        } else {
          emitAppToast(
            `${label} issued, but SMS failed: ${json.smsError || 'Check SMS settings.'}`,
            'info'
          );
        }
      } else {
        emitAppToast(`${label} saved to Issued History.`, 'success');
      }

      if (json.certificate) {
        setViewingSavedRecord(json.certificate);
      }
    } catch (err) {
      emitAppToast(
        err instanceof Error ? err.message : 'Unable to issue certificate.',
        'error'
      );
    } finally {
      setIssuing(false);
    }
  };

  const handleBackToNewDraft = () => {
    setViewingSavedRecord(null);
    setBodyManuallyEdited(false);
    setDraft((prev) => ({
      ...prev,
      serialNo: buildNextSerial(prev.type, history),
      issueDate: todayIso,
      customBody: '',
    }));
  };

  const handleViewSaved = (cert: IssuedCertificateRecord) => {
    setViewingSavedRecord(cert);
    setSubTab('create');
  };

  const handleResendSms = async (cert: IssuedCertificateRecord) => {
    setResendingId(cert.id);
    try {
      const res = await fetch(`/api/admin/certificates/${encodeURIComponent(cert.id)}/resend-sms`, {
        method: 'POST',
        headers: authHeaders(),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        certificates?: IssuedCertificateRecord[];
        error?: string;
      };
      if (Array.isArray(json.certificates)) {
        setHistory(json.certificates);
      }
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'SMS resend failed.');
      }
      emitAppToast(`Certificate SMS re-sent to ${cert.phone}.`, 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'SMS resend failed.', 'error');
    } finally {
      setResendingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/certificates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        certificates?: IssuedCertificateRecord[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to delete certificate.');
      }
      if (Array.isArray(json.certificates)) {
        setHistory(json.certificates);
      } else {
        setHistory((prev) => prev.filter((c) => c.id !== id));
      }
      if (viewingSavedRecord?.id === id) {
        setViewingSavedRecord(null);
      }
      setConfirmDeleteId(null);
      emitAppToast('Certificate record deleted.', 'success');
    } catch (err) {
      emitAppToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return history.filter((c) => {
      if (historyTypeFilter !== 'all' && c.type !== historyTypeFilter) return false;
      if (!q) return true;
      return (
        c.studentName.toLowerCase().includes(q) ||
        c.studentCode.toLowerCase().includes(q) ||
        c.serialNo.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.className.toLowerCase().includes(q)
      );
    });
  }, [history, historySearch, historyTypeFilter]);

  const stats = useMemo(() => {
    let prottoyonCount = 0;
    let tcCount = 0;
    let smsSentCount = 0;
    for (const c of history) {
      if (c.type === 'tc') tcCount++;
      else prottoyonCount++;
      if (c.smsSent) smsSentCount++;
    }
    return { total: history.length, prottoyonCount, tcCount, smsSentCount };
  }, [history]);

  const isBn = activePreview.language === 'bn';
  const isTc = activePreview.type === 'tc';
  const fontStyle = isBn
    ? { fontFamily: '"Noto Serif Bengali", "DM Sans", serif' }
    : { fontFamily: '"Cormorant Garamond", "DM Sans", Georgia, serif' };
  const titleFontStyle = isBn
    ? { fontFamily: '"Noto Serif Bengali", serif' }
    : { fontFamily: '"Cinzel", "Cormorant Garamond", Georgia, serif' };

  const primaryColor = isTc ? '#065f46' : '#14245e';
  const goldColor = '#b58b3c';

  const tcRows: { labelBn: string; labelEn: string; value: string }[] = [
    {
      labelBn: 'শিক্ষার্থী আইডি / রেজিঃ নং',
      labelEn: 'Student ID / Reg. No.',
      value: activePreview.studentCode || '—',
    },
    {
      labelBn: 'শিক্ষার্থীর নাম',
      labelEn: 'Name of the Student',
      value: activePreview.studentName || '—',
    },
    {
      labelBn: 'পিতার নাম',
      labelEn: "Father's Name",
      value: activePreview.fatherName || '—',
    },
    {
      labelBn: 'মাতার নাম',
      labelEn: "Mother's Name",
      value: activePreview.motherName || '—',
    },
    {
      labelBn: 'জন্ম তারিখ',
      labelEn: 'Date of Birth',
      value: formatDisplayDate(activePreview.dateOfBirth, activePreview.language),
    },
    {
      labelBn: 'শ্রেণি ও শাখা',
      labelEn: 'Class & Section',
      value: activePreview.className
        ? `${activePreview.className}${activePreview.section ? ` (${activePreview.section})` : ''}`
        : '—',
    },
    {
      labelBn: 'রোল নং',
      labelEn: 'Class Roll No.',
      value:
        activePreview.rollNo > 0
          ? isBn
            ? toBanglaDigits(activePreview.rollNo)
            : String(activePreview.rollNo)
          : '—',
    },
    {
      labelBn: 'শিক্ষাবর্ষ',
      labelEn: 'Academic Session',
      value: activePreview.session
        ? isBn
          ? toBanglaDigits(activePreview.session)
          : activePreview.session
        : '—',
    },
    {
      labelBn: 'ভর্তির তারিখ',
      labelEn: 'Date of Admission',
      value: formatDisplayDate(activePreview.admissionDate, activePreview.language),
    },
    {
      labelBn: 'প্রতিষ্ঠান ত্যাগের তারিখ',
      labelEn: 'Date of Leaving',
      value: formatDisplayDate(activePreview.leavingDate, activePreview.language),
    },
    {
      labelBn: 'ছাড়পত্র গ্রহণের কারণ',
      labelEn: 'Reason for Leaving',
      value: activePreview.reasonForLeaving || '—',
    },
    {
      labelBn: 'বেতন ও পাওনাদি পরিশোধের অবস্থা',
      labelEn: 'Dues & Fee Clearance Status',
      value: activePreview.duesStatus || '—',
    },
    {
      labelBn: 'আচরণ, চরিত্র ও অগ্রগতি',
      labelEn: 'Conduct, Character & Progress',
      value: [activePreview.conduct, activePreview.promotionStatus]
        .filter(Boolean)
        .join(' — ') || '—',
    },
  ];

  const hasValidPhone = draft.phone.replace(/\D/g, '').length >= 6;

  return (
    <div className="space-y-5">
      {/* Page Header & Sub-tabs */}
      <div className="no-print flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-900 to-amber-700 text-white shadow-sm">
            <ScrollText className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              Certificates (Prottoyon Potro & TC Paper)
            </h2>
            <p className="text-xs text-slate-500">
              Issue official print-ready A4 Testimonial & Transfer Certificates with instant guardian SMS notifications.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={() => setSubTab('create')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              subTab === 'create'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Award className="h-3.5 w-3.5" />
            Create & Issue
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('history');
              void fetchHistory();
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition ${
              subTab === 'history'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Issued History
            <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 tabular-nums">
              {history.length}
            </span>
          </button>
        </div>
      </div>

      {subTab === 'create' ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[410px_minmax(0,1fr)]">
          {/* Left Control Panel */}
          <div className="no-print space-y-4">
            {viewingSavedRecord && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    Viewing saved certificate <strong>{viewingSavedRecord.serialNo}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleBackToNewDraft}
                  className="shrink-0 rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800"
                >
                  New Draft
                </button>
              </div>
            )}

            {/* Type & Language */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-4">
              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Certificate Type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleTypeChange('prottoyon')}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      draft.type === 'prottoyon'
                        ? 'border-indigo-900 bg-indigo-950 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Award className="h-4 w-4" />
                    Prottoyon Potro
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTypeChange('tc')}
                    className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                      draft.type === 'tc'
                        ? 'border-emerald-800 bg-emerald-800 text-white shadow-sm'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    TC Paper
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Template Language
                  </label>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
                    <button
                      type="button"
                      onClick={() => handleLanguageChange('bn')}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        draft.language === 'bn'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      বাংলা
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLanguageChange('en')}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        draft.language === 'en'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      English
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={draft.issueDate}
                    onChange={(e) => {
                      setViewingSavedRecord(null);
                      setDraft((prev) => ({ ...prev, issueDate: e.target.value }));
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Serial / Reference No
                </label>
                <input
                  type="text"
                  value={draft.serialNo}
                  onChange={(e) => {
                    setViewingSavedRecord(null);
                    setDraft((prev) => ({ ...prev, serialNo: e.target.value }));
                  }}
                  placeholder="PP-2026-001"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Student Selection */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                  Select Student
                </span>
                <span className="text-[11px] text-slate-400">
                  {filteredStudents.length} students
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">All Classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search name / ID"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-2.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <select
                value={draft.studentId}
                onChange={(e) => {
                  const found = students.find((s) => s.id === e.target.value);
                  if (found) applyStudentToDraft(found);
                }}
                className="w-full rounded-xl border border-indigo-200 bg-indigo-50/40 px-3 py-2.5 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:outline-none"
              >
                <option value="">— Choose a student to auto-fill —</option>
                {filteredStudents.map((stu) => {
                  const cls = classMap.get(stu.classId);
                  return (
                    <option key={stu.id} value={stu.id}>
                      {stu.name} · {cls?.name || 'Class'} (Roll {stu.rollNo}) · {stu.studentCode}
                      {stu.status !== 'active' ? ` [${stu.status}]` : ''}
                    </option>
                  );
                })}
              </select>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Guardian / Student Phone (for SMS)
                </label>
                <input
                  type="text"
                  value={draft.phone}
                  onChange={(e) => {
                    setViewingSavedRecord(null);
                    setDraft((prev) => ({ ...prev, phone: e.target.value }));
                  }}
                  placeholder="01XXXXXXXXX"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowStudentOverrides((v) => !v)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
              >
                <span>Edit Student Details Manually</span>
                {showStudentOverrides ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showStudentOverrides && (
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <div className="col-span-2">
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Student Name
                    </label>
                    <input
                      type="text"
                      value={draft.studentName}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, studentName: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Father&apos;s Name
                    </label>
                    <input
                      type="text"
                      value={draft.fatherName}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, fatherName: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Mother&apos;s Name
                    </label>
                    <input
                      type="text"
                      value={draft.motherName}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, motherName: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Student ID
                    </label>
                    <input
                      type="text"
                      value={draft.studentCode}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, studentCode: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={draft.dateOfBirth}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, dateOfBirth: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Class
                    </label>
                    <input
                      type="text"
                      value={draft.className}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, className: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Section
                    </label>
                    <input
                      type="text"
                      value={draft.section}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, section: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Roll No
                    </label>
                    <input
                      type="number"
                      value={draft.rollNo || ''}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, rollNo: Number(e.target.value) || 0 }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[10px] font-semibold text-slate-500">
                      Session
                    </label>
                    <input
                      type="text"
                      value={draft.session}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, session: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Template-Specific Fields */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Conduct / Character
                </label>
                <select
                  value={draft.conduct}
                  onChange={(e) => {
                    setViewingSavedRecord(null);
                    setDraft((prev) => ({ ...prev, conduct: e.target.value }));
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none"
                >
                  {CONDUCT_PRESETS[draft.language].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {draft.type === 'prottoyon' ? (
                <>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Academic Result / GPA (Optional)
                    </label>
                    <input
                      type="text"
                      value={draft.academicResult}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, academicResult: e.target.value }));
                      }}
                      placeholder={
                        draft.language === 'bn'
                          ? 'যেমন: জিপিএ ৫.০০ / বার্ষিক পরীক্ষায় প্রথম স্থান'
                          : 'e.g. GPA 5.00 in Annual Exam'
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Certificate Body Text
                      </label>
                      {bodyManuallyEdited && (
                        <button
                          type="button"
                          onClick={() => {
                            setBodyManuallyEdited(false);
                            setDraft((prev) => ({ ...prev, customBody: '' }));
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:underline"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reset
                        </button>
                      )}
                    </div>
                    <textarea
                      rows={5}
                      value={
                        bodyManuallyEdited
                          ? draft.customBody
                          : buildDefaultProttoyonBody(draft, settings.collegeName)
                      }
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setBodyManuallyEdited(true);
                        setDraft((prev) => ({ ...prev, customBody: e.target.value }));
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs leading-relaxed text-slate-800 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Admission Date
                      </label>
                      <input
                        type="date"
                        value={draft.admissionDate}
                        onChange={(e) => {
                          setViewingSavedRecord(null);
                          setDraft((prev) => ({ ...prev, admissionDate: e.target.value }));
                        }}
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Leaving Date
                      </label>
                      <input
                        type="date"
                        value={draft.leavingDate}
                        onChange={(e) => {
                          setViewingSavedRecord(null);
                          setDraft((prev) => ({ ...prev, leavingDate: e.target.value }));
                        }}
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Reason for Leaving
                    </label>
                    <input
                      type="text"
                      value={draft.reasonForLeaving}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, reasonForLeaving: e.target.value }));
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {TC_REASON_PRESETS[draft.language].map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => {
                            setViewingSavedRecord(null);
                            setDraft((prev) => ({ ...prev, reasonForLeaving: reason }));
                          }}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Dues / Fee Clearance Status
                    </label>
                    <input
                      type="text"
                      value={draft.duesStatus}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, duesStatus: e.target.value }));
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Promotion / Progress Status
                    </label>
                    <input
                      type="text"
                      value={draft.promotionStatus}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, promotionStatus: e.target.value }));
                      }}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Remarks (Optional)
                    </label>
                    <input
                      type="text"
                      value={draft.remarks}
                      onChange={(e) => {
                        setViewingSavedRecord(null);
                        setDraft((prev) => ({ ...prev, remarks: e.target.value }));
                      }}
                      placeholder={
                        draft.language === 'bn' ? 'অতিরিক্ত মন্তব্য (যদি থাকে)' : 'Additional notes...'
                      }
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  {draft.studentId && onUpdateStudent && (
                    <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markInactiveOnTc}
                        onChange={(e) => setMarkInactiveOnTc(e.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded border-amber-300 text-emerald-700"
                      />
                      <span>
                        Mark student as <strong>Inactive / Transferred</strong> when TC is issued
                      </span>
                    </label>
                  )}
                </>
              )}
            </div>

            {/* SMS & Actions */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-800">
                  <MessageSquare className="h-4 w-4 text-indigo-600" />
                  Send Guardian SMS Notification
                </span>
                <input
                  type="checkbox"
                  checked={sendSms}
                  onChange={(e) => setSendSms(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
              </label>

              {sendSms && (
                <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-[11px] leading-relaxed text-indigo-950">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                    <span>SMS Preview</span>
                    <span>{hasValidPhone ? draft.phone : 'No phone'}</span>
                  </div>
                  <p>{smsPreviewText}</p>
                  {!hasValidPhone && (
                    <p className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      Add a valid phone number above to deliver SMS.
                    </p>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={issuing || Boolean(viewingSavedRecord)}
                  onClick={handleIssue}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-900 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-950 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {issuing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {sendSms ? 'Issue & Send SMS' : 'Issue & Save'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-xs transition hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" />
                  Print / Save PDF
                </button>
              </div>
            </div>
          </div>

          {/* Right Live A4 Preview */}
          <div className="flex flex-col items-center">
            <div className="no-print mb-2 flex w-full max-w-[794px] items-center justify-between px-1 text-xs text-slate-500">
              <span>
                Live A4 Preview —{' '}
                <strong className="text-slate-700">
                  {isTc ? 'Transfer Certificate (TC Paper)' : 'Prottoyon Potro (Testimonial)'}
                </strong>
              </span>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 font-semibold text-indigo-700 hover:underline"
              >
                <Printer className="h-3.5 w-3.5" />
                Print A4
              </button>
            </div>

            {/* Printable A4 Sheet */}
            <div
              className="certificate-print-sheet relative w-full max-w-[794px] overflow-hidden rounded-lg shadow-xl ring-1 ring-slate-200"
              style={{
                minHeight: '1040px',
                backgroundColor: isTc ? '#ffffff' : '#fffdf8',
                padding: '22px',
                ...fontStyle,
              }}
            >
              {/* Outer Ornamental Border */}
              <div
                className="relative flex min-h-[996px] flex-col justify-between p-2"
                style={{
                  border: `4px solid ${primaryColor}`,
                }}
              >
                {/* Inner Gold Hairline Border */}
                <div
                  className="relative flex flex-1 flex-col justify-between px-8 py-8 sm:px-12 sm:py-10"
                  style={{
                    border: `2px solid ${goldColor}`,
                  }}
                >
                  {/* Delicate Corner Flourishes */}
                  <CornerFlourish
                    className="pointer-events-none absolute left-1 top-1 h-14 w-14"
                    color={goldColor}
                  />
                  <CornerFlourish
                    className="pointer-events-none absolute right-1 top-1 h-14 w-14 -scale-x-100"
                    color={goldColor}
                  />
                  <CornerFlourish
                    className="pointer-events-none absolute bottom-1 left-1 h-14 w-14 -scale-y-100"
                    color={goldColor}
                  />
                  <CornerFlourish
                    className="pointer-events-none absolute bottom-1 right-1 h-14 w-14 -scale-x-100 -scale-y-100"
                    color={goldColor}
                  />

                  {/* Faint Centered Institutional Watermark */}
                  {settings.logoUrl && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <img
                        src={settings.logoUrl}
                        alt=""
                        className="h-72 w-72 object-contain opacity-[0.045]"
                      />
                    </div>
                  )}

                  {/* Top Content Wrapper */}
                  <div className="relative z-10">
                    {/* Official College Header */}
                    <div
                      className="flex flex-col items-center border-b-2 pb-5 text-center"
                      style={{ borderColor: goldColor }}
                    >
                      <div className="flex w-full items-center justify-center gap-4">
                        {settings.logoUrl && (
                          <img
                            src={settings.logoUrl}
                            alt={settings.collegeName}
                            className="h-18 w-18 shrink-0 rounded-full border-2 object-contain bg-white p-1 shadow-xs"
                            style={{ borderColor: goldColor }}
                          />
                        )}
                        <div className="text-center">
                          <h1
                            className="text-2xl font-bold tracking-wide sm:text-3xl"
                            style={{ color: primaryColor, ...titleFontStyle }}
                          >
                            {settings.collegeName}
                          </h1>
                          {settings.collegeSubtitle && (
                            <p className="mt-1 text-sm font-medium text-slate-600">
                              {settings.collegeSubtitle}
                            </p>
                          )}
                          <p className="mt-1 text-xs text-slate-600">
                            {[settings.address, settings.phone && `Phone: ${settings.phone}`]
                              .filter(Boolean)
                              .join('  •  ')}
                          </p>
                          <p className="mt-0.5 text-[11px] font-semibold tracking-wide text-slate-500">
                            {[
                              settings.email,
                              settings.website,
                              settings.eiinCode && `EIIN: ${settings.eiinCode}`,
                            ]
                              .filter(Boolean)
                              .join('  |  ')}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Title Ribbon */}
                    <div className="my-6 flex justify-center">
                      <div
                        className="inline-flex flex-col items-center rounded-sm border-2 px-10 py-2.5 text-center shadow-xs"
                        style={{
                          borderColor: goldColor,
                          backgroundColor: primaryColor,
                        }}
                      >
                        <span
                          className="text-xl font-bold tracking-[0.14em] text-white sm:text-2xl"
                          style={titleFontStyle}
                        >
                          {isTc
                            ? isBn
                              ? 'ছাড়পত্র (টি.সি.)'
                              : 'TRANSFER CERTIFICATE'
                            : isBn
                            ? 'প্রত্যয়ন পত্র'
                            : 'TESTIMONIAL'}
                        </span>
                        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-amber-200">
                          {isTc
                            ? isBn
                              ? 'Transfer Certificate'
                              : 'Official Leaving Certificate'
                            : isBn
                            ? 'Character & Study Certificate'
                            : 'Character & Bonafide Certificate'}
                        </span>
                      </div>
                    </div>

                    {/* Ref / Serial & Issue Date Bar */}
                    <div className="mb-7 flex items-center justify-between gap-4 border-b border-dashed border-slate-300 pb-2.5 text-sm font-semibold text-slate-800">
                      <div>
                        <span style={{ color: primaryColor }}>
                          {isTc
                            ? isBn
                              ? 'ক্রমিক নং: '
                              : 'TC Ref No: '
                            : isBn
                            ? 'স্মারক নং: '
                            : 'Ref No: '}
                        </span>
                        <span className="font-mono text-[13px]">
                          {activePreview.serialNo || '—'}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: primaryColor }}>
                          {isBn ? 'তারিখ: ' : 'Date: '}
                        </span>
                        <span className="font-mono text-[13px]">
                          {formatDisplayDate(activePreview.issueDate, activePreview.language)}
                        </span>
                      </div>
                    </div>

                    {/* Template Body */}
                    {isTc ? (
                      <div className="space-y-5">
                        <table className="w-full border-collapse text-[13.5px]">
                          <tbody>
                            {tcRows.map((row, idx) => (
                              <tr
                                key={row.labelEn}
                                style={{
                                  backgroundColor: idx % 2 === 0 ? '#f8faf9' : '#ffffff',
                                }}
                              >
                                <td
                                  className="w-10 border px-2.5 py-2 text-center font-mono text-xs font-bold"
                                  style={{ borderColor: '#cbd5e1', color: primaryColor }}
                                >
                                  {isBn ? toBanglaDigits(idx + 1) : idx + 1}
                                </td>
                                <td
                                  className="w-[42%] border px-3.5 py-2 font-semibold text-slate-700"
                                  style={{ borderColor: '#cbd5e1' }}
                                >
                                  {isBn ? row.labelBn : row.labelEn}
                                </td>
                                <td
                                  className="border px-3.5 py-2 font-bold text-slate-900"
                                  style={{ borderColor: '#cbd5e1' }}
                                >
                                  {row.value}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>

                        {activePreview.remarks && (
                          <div
                            className="rounded border-l-4 bg-slate-50 px-4 py-2.5 text-sm text-slate-700"
                            style={{ borderColor: goldColor }}
                          >
                            <strong style={{ color: primaryColor }}>
                              {isBn ? 'মন্তব্য: ' : 'Remarks: '}
                            </strong>
                            {activePreview.remarks}
                          </div>
                        )}

                        <p className="pt-1 text-justify text-[14px] leading-relaxed text-slate-800">
                          {isBn
                            ? 'উপর্যুক্ত তথ্যাদি প্রতিষ্ঠানের সংরক্ষিত মূল রেজিস্টার অনুযায়ী সঠিক বলে প্রত্যয়ন করা হলো। আমি তাঁর জীবনের সার্বিক সাফল্য ও উজ্জ্বল ভবিষ্যৎ কামনা করি।'
                            : 'Certified that the above information has been carefully verified against the original admission and accounts registers of the institution. I wish him/her every success in future studies and endeavors.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-6">
                        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-lg border border-amber-200/80 bg-amber-50/40 px-4 py-2.5 text-xs font-semibold text-slate-700">
                          <span>
                            {isBn ? 'শিক্ষার্থী আইডি:' : 'Student ID:'}{' '}
                            <strong className="font-mono text-slate-900">
                              {activePreview.studentCode || '—'}
                            </strong>
                          </span>
                          <span>
                            {isBn ? 'শ্রেণি:' : 'Class:'}{' '}
                            <strong className="text-slate-900">
                              {activePreview.className || '—'}
                              {activePreview.section ? ` (${activePreview.section})` : ''}
                            </strong>
                          </span>
                          <span>
                            {isBn ? 'রোল:' : 'Roll:'}{' '}
                            <strong className="font-mono text-slate-900">
                              {activePreview.rollNo > 0
                                ? isBn
                                  ? toBanglaDigits(activePreview.rollNo)
                                  : activePreview.rollNo
                                : '—'}
                            </strong>
                          </span>
                          <span>
                            {isBn ? 'শিক্ষাবর্ষ:' : 'Session:'}{' '}
                            <strong className="font-mono text-slate-900">
                              {activePreview.session
                                ? isBn
                                  ? toBanglaDigits(activePreview.session)
                                  : activePreview.session
                                : '—'}
                            </strong>
                          </span>
                        </div>

                        <p
                          className="whitespace-pre-line text-justify text-[16.5px] text-slate-900"
                          style={{ lineHeight: isBn ? 2.15 : 1.95 }}
                        >
                          {effectiveProttoyonBody}
                        </p>

                        <div className="grid grid-cols-2 gap-4 pt-3 text-sm text-slate-700">
                          <div className="rounded border border-slate-200/80 bg-white/80 px-4 py-2.5">
                            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              {isBn ? 'জন্ম তারিখ' : 'Date of Birth'}
                            </span>
                            <span className="font-bold text-slate-900">
                              {formatDisplayDate(
                                activePreview.dateOfBirth,
                                activePreview.language
                              )}
                            </span>
                          </div>
                          <div className="rounded border border-slate-200/80 bg-white/80 px-4 py-2.5">
                            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              {isBn ? 'চরিত্র ও আচরণ' : 'Character & Conduct'}
                            </span>
                            <span className="font-bold" style={{ color: primaryColor }}>
                              {activePreview.conduct || '—'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Bottom Signature & Official Seal Block */}
                  <div className="relative z-10 mt-14">
                    <div className="grid grid-cols-3 items-end gap-4 pt-4 text-center">
                      <div>
                        <div className="mx-auto mb-2 h-12 w-36 border-b border-slate-500" />
                        <p className="text-xs font-bold text-slate-800">
                          {isTc
                            ? isBn
                              ? 'প্রস্তুতকারী / অফিস সহকারী'
                              : 'Prepared By'
                            : isBn
                            ? 'শ্রেণি শিক্ষক'
                            : 'Class Teacher'}
                        </p>
                      </div>

                      <div>
                        <OfficialSeal
                          schoolName={settings.collegeName}
                          eiinCode={settings.eiinCode}
                          accentHex={primaryColor}
                          lang={activePreview.language}
                        />
                      </div>

                      <div>
                        <div className="mx-auto mb-2 flex h-12 w-40 items-end justify-center border-b border-slate-500 pb-1">
                          {settings.principalSignatureUrl && (
                            <img
                              src={settings.principalSignatureUrl}
                              alt="Principal Signature"
                              className="max-h-11 max-w-full object-contain"
                            />
                          )}
                        </div>
                        <p className="text-xs font-bold" style={{ color: primaryColor }}>
                          {settings.principalName ||
                            (isBn ? 'অধ্যক্ষ / প্রধান শিক্ষক' : 'Principal / Headmaster')}
                        </p>
                        <p className="text-[11px] font-medium text-slate-600">
                          {isBn ? 'অধ্যক্ষ / প্রধান শিক্ষক' : 'Principal / Headmaster'}
                        </p>
                      </div>
                    </div>

                    <div
                      className="mt-6 flex items-center justify-between border-t pt-2.5 text-[10px] font-medium text-slate-500"
                      style={{ borderColor: `${goldColor}88` }}
                    >
                      <span>{settings.collegeName}</span>
                      <span className="font-mono">Ref: {activePreview.serialNo || '—'}</span>
                      <span>
                        {isBn
                          ? 'কম্পিউটার জেনারেটেড অফিসিয়াল সার্টিফিকেট'
                          : 'Official Computer-Generated Certificate'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* Issued History Tab */
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Issued
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{stats.total}</p>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
                Prottoyon Potro
              </p>
              <p className="mt-1 text-2xl font-bold text-indigo-900 tabular-nums">
                {stats.prottoyonCount}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
                TC Papers
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-900 tabular-nums">
                {stats.tcCount}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 shadow-xs">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-700">
                SMS Delivered
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-900 tabular-nums">
                {stats.smsSentCount}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search student, ID, serial, or phone..."
                    className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <select
                  value={historyTypeFilter}
                  onChange={(e) =>
                    setHistoryTypeFilter(e.target.value as 'all' | StudentCertificateType)
                  }
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">All Types</option>
                  <option value="prottoyon">Prottoyon Potro</option>
                  <option value="tc">TC Paper</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => void fetchHistory()}
                disabled={historyLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${historyLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {historyError && (
              <div className="m-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {historyError}
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Ref / Serial</th>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Issued Date</th>
                    <th className="px-4 py-3">SMS Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyLoading && history.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-indigo-500" />
                        Loading issued certificates...
                      </td>
                    </tr>
                  ) : filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                        No certificates issued yet. Switch to <strong>Create & Issue</strong> to create your first Prottoyon Potro or TC Paper.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((cert) => (
                      <tr key={cert.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs font-bold text-slate-800">
                            {cert.serialNo}
                          </span>
                          <div className="text-[10px] text-slate-400">
                            {cert.language === 'bn' ? 'বাংলা' : 'English'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{cert.studentName}</div>
                          <div className="text-[11px] text-slate-500">
                            {cert.className || '—'}
                            {cert.section ? ` (${cert.section})` : ''} · Roll {cert.rollNo} ·{' '}
                            {cert.studentCode || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              cert.type === 'tc'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-indigo-200 bg-indigo-50 text-indigo-800'
                            }`}
                          >
                            {cert.type === 'tc' ? 'TC Paper' : 'Prottoyon Potro'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-800">{cert.issueDate}</div>
                          <div className="text-[10px] text-slate-400">
                            {formatBdDateTime(cert.createdAt)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {cert.smsSent ? (
                            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              <CheckCircle2 className="h-3 w-3" />
                              Sent
                            </span>
                          ) : (
                            <span
                              title={cert.smsError || 'SMS not sent'}
                              className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800"
                            >
                              <XCircle className="h-3 w-3" />
                              Not Sent
                            </span>
                          )}
                          {cert.phone && (
                            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {cert.phone}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleViewSaved(cert)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Printer className="h-3 w-3" />
                              View / Print
                            </button>
                            <button
                              type="button"
                              disabled={resendingId === cert.id || !cert.phone}
                              onClick={() => void handleResendSms(cert)}
                              title={cert.phone ? 'Re-send SMS' : 'No phone number'}
                              className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                            >
                              {resendingId === cert.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Send className="h-3 w-3" />
                              )}
                              SMS
                            </button>
                            {confirmDeleteId === cert.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingId === cert.id}
                                  onClick={() => void handleDelete(cert.id)}
                                  className="rounded-lg bg-rose-600 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {deletingId === cert.id ? '...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="rounded-lg border border-slate-200 px-2 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(cert.id)}
                                className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-700 hover:bg-rose-100"
                                title="Delete record"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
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
