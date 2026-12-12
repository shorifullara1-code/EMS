import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  FilePenLine,
  ListChecks,
  PenTool,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import {
  CollegeClass,
  CollegeSettings,
  CqQuestionItem,
  ExamConfig,
  McqQuestionItem,
  QuestionPaper,
  QuestionPaperLanguage,
  QuestionPaperType,
} from '../types/college';
import { generateId } from '../utils/formatters';

interface QuestionMakerViewProps {
  questionPapers: QuestionPaper[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  exams: ExamConfig[];
  settings: CollegeSettings;
  createdByName?: string;
  onSavePaper: (paper: QuestionPaper) => void;
  onDeletePaper: (paperId: string) => void;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const EN_OPTION_LABELS = ['A', 'B', 'C', 'D'] as const;
const BN_OPTION_LABELS = ['ক', 'খ', 'গ', 'ঘ'] as const;
const EN_CQ_LABELS = ['a', 'b', 'c', 'd', 'e', 'f'] as const;
const BN_CQ_LABELS = ['ক', 'খ', 'গ', 'ঘ', 'ঙ', 'চ'] as const;

function toLocalizedNumber(num: number, lang: QuestionPaperLanguage): string {
  const str = String(num);
  if (lang === 'en') return str;
  return str.replace(/\d/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

function createBlankMcq(): McqQuestionItem {
  return {
    id: generateId('mcq'),
    question: '',
    options: ['', '', '', ''],
    correctIndex: undefined,
    marks: 1,
  };
}

function createBlankCq(lang: QuestionPaperLanguage): CqQuestionItem {
  const labels = lang === 'bn' ? BN_CQ_LABELS : EN_CQ_LABELS;
  return {
    id: generateId('cq'),
    stimulus: '',
    subQuestions: [
      { label: labels[0], prompt: '', marks: 1 },
      { label: labels[1], prompt: '', marks: 2 },
      { label: labels[2], prompt: '', marks: 3 },
      { label: labels[3], prompt: '', marks: 4 },
    ],
  };
}

function createStarterPaper(
  paperType: QuestionPaperType,
  classes: CollegeClass[],
  settings: CollegeSettings,
  createdByName?: string
): QuestionPaper {
  const now = new Date().toISOString();
  const defaultClass = classes[0];
  return {
    id: generateId('qpaper'),
    title: 'Half-Yearly Examination',
    paperType,
    languageMode: 'en',
    academicYear: settings.academicSession || '2026-2027',
    classId: defaultClass?.id ?? 'custom',
    classNameOverride: defaultClass ? undefined : 'HSC 1st Year',
    subjectName: 'Physics 1st Paper',
    subjectCode: '174',
    examDate: new Date().toISOString().slice(0, 10),
    durationText:
      paperType === 'mcq'
        ? '30 Minutes'
        : paperType === 'cq'
        ? '2 Hours 30 Minutes'
        : '3 Hours',
    setCode: 'Set - A',
    instructions:
      paperType === 'mcq'
        ? 'Choose the correct answer and darken the circle on the OMR sheet. Each question carries 1 mark.'
        : paperType === 'cq'
        ? 'Read the stems carefully and answer the required number of creative questions.'
        : 'Answer both Part A (MCQ) and Part B (Creative Questions) within the allotted time.',
    mcqSectionTitle: 'Part A: Multiple Choice Questions (MCQ)',
    cqSectionTitle: 'Part B: Creative Questions (CQ)',
    cqInstruction: 'Answer all questions from this section.',
    mcqColumns: 2,
    mcqQuestions:
      paperType === 'mcq' || paperType === 'both' ? [createBlankMcq()] : [],
    cqQuestions:
      paperType === 'cq' || paperType === 'both' ? [createBlankCq('en')] : [],
    createdBy: createdByName,
    createdAt: now,
    updatedAt: now,
  };
}

export function QuestionMakerView({
  questionPapers,
  classes,
  classMap,
  exams,
  settings,
  createdByName,
  onSavePaper,
  onDeletePaper,
}: QuestionMakerViewProps) {
  const [selectedPaperId, setSelectedPaperId] = useState<string>(
    questionPapers[0]?.id ?? ''
  );
  const [viewMode, setViewMode] = useState<'builder' | 'preview' | 'omr'>('builder');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [printAnswerKey, setPrintAnswerKey] = useState<boolean>(false);
  const [showLogoInPrint, setShowLogoInPrint] = useState<boolean>(true);
  const [printFontSize, setPrintFontSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [useOmrBubblesOnPaper, setUseOmrBubblesOnPaper] = useState<boolean>(true);
  const [attachOmrToPaper, setAttachOmrToPaper] = useState<boolean>(false);
  const [omrCountMode, setOmrCountMode] = useState<
    'auto' | '15' | '25' | '30' | '40' | '50'
  >('auto');
  const [toastMsg, setToastMsg] = useState('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3000);
  };

  const filteredPapers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return questionPapers.filter((p) => {
      if (filterClassId !== 'all' && p.classId !== filterClassId) return false;
      if (!q) return true;
      const clsName =
        p.classNameOverride || classMap.get(p.classId)?.name || '';
      return (
        p.title.toLowerCase().includes(q) ||
        p.subjectName.toLowerCase().includes(q) ||
        (p.subjectCode ?? '').toLowerCase().includes(q) ||
        clsName.toLowerCase().includes(q)
      );
    });
  }, [questionPapers, searchQuery, filterClassId, classMap]);

  const activePaper = useMemo(() => {
    return (
      questionPapers.find((p) => p.id === selectedPaperId) ??
      filteredPapers[0] ??
      questionPapers[0] ??
      null
    );
  }, [questionPapers, filteredPapers, selectedPaperId]);

  const updateActivePaper = (patch: Partial<QuestionPaper>) => {
    if (!activePaper) return;
    onSavePaper({
      ...activePaper,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCreateNewPaper = (
    type: QuestionPaperType = 'both',
    targetView: 'builder' | 'preview' | 'omr' = 'builder'
  ) => {
    const created = createStarterPaper(type, classes, settings, createdByName);
    if (targetView === 'omr') {
      created.mcqQuestions = [];
      created.cqQuestions = [];
    }
    onSavePaper(created);
    setSelectedPaperId(created.id);
    setViewMode(targetView);
    showToast(
      targetView === 'omr'
        ? 'Created new Board OMR sheet.'
        : 'Created new question paper.'
    );
  };

  const handleDuplicatePaper = () => {
    if (!activePaper) return;
    const now = new Date().toISOString();
    const copy: QuestionPaper = {
      ...structuredClone(activePaper),
      id: generateId('qpaper'),
      title: `${activePaper.title} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    onSavePaper(copy);
    setSelectedPaperId(copy.id);
    showToast('Duplicated question paper.');
  };

  const handleDeleteActivePaper = () => {
    if (!activePaper) return;
    const remaining = questionPapers.filter((p) => p.id !== activePaper.id);
    onDeletePaper(activePaper.id);
    setSelectedPaperId(remaining[0]?.id ?? '');
    showToast('Deleted question paper.');
  };

  const handleApplyExamPreset = (examId: string) => {
    if (!activePaper || !examId) return;
    const ex = exams.find((e) => e.id === examId);
    if (!ex) return;
    const firstClassId = ex.classIds[0] ?? activePaper.classId;
    const firstSubject = ex.subjects[0];
    updateActivePaper({
      title: ex.name,
      academicYear: ex.academicYear,
      classId: firstClassId,
      classNameOverride: undefined,
      subjectName: firstSubject?.subjectName ?? activePaper.subjectName,
      subjectCode: firstSubject?.subjectCode ?? activePaper.subjectCode,
      examDate: firstSubject?.examDate ?? activePaper.examDate,
    });
    showToast(`Applied details from ${ex.name}.`);
  };

  const handleLanguageChange = (nextLang: QuestionPaperLanguage) => {
    if (!activePaper) return;
    const targetLabels = nextLang === 'bn' ? BN_CQ_LABELS : EN_CQ_LABELS;
    const updatedCqs = activePaper.cqQuestions.map((cq) => ({
      ...cq,
      subQuestions: cq.subQuestions.map((sq, idx) => ({
        ...sq,
        label: targetLabels[idx] ?? sq.label,
      })),
    }));
    updateActivePaper({
      languageMode: nextLang,
      cqQuestions: updatedCqs,
    });
  };

  // MCQ Helpers
  const handleAddMcq = (count = 1) => {
    if (!activePaper) return;
    const additions = Array.from({ length: count }, () => createBlankMcq());
    updateActivePaper({
      mcqQuestions: [...activePaper.mcqQuestions, ...additions],
    });
  };

  const handleUpdateMcq = (
    mcqId: string,
    patch: Partial<McqQuestionItem>
  ) => {
    if (!activePaper) return;
    updateActivePaper({
      mcqQuestions: activePaper.mcqQuestions.map((m) =>
        m.id === mcqId ? { ...m, ...patch } : m
      ),
    });
  };

  const handleUpdateMcqOption = (
    mcqId: string,
    optIdx: number,
    value: string
  ) => {
    if (!activePaper) return;
    updateActivePaper({
      mcqQuestions: activePaper.mcqQuestions.map((m) => {
        if (m.id !== mcqId) return m;
        const nextOpts: [string, string, string, string] = [...m.options] as [
          string,
          string,
          string,
          string,
        ];
        nextOpts[optIdx] = value;
        return { ...m, options: nextOpts };
      }),
    });
  };

  const handleMoveMcq = (index: number, direction: -1 | 1) => {
    if (!activePaper) return;
    const target = index + direction;
    if (target < 0 || target >= activePaper.mcqQuestions.length) return;
    const list = [...activePaper.mcqQuestions];
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    updateActivePaper({ mcqQuestions: list });
  };

  const handleDeleteMcq = (mcqId: string) => {
    if (!activePaper) return;
    updateActivePaper({
      mcqQuestions: activePaper.mcqQuestions.filter((m) => m.id !== mcqId),
    });
  };

  // CQ Helpers
  const handleAddCq = () => {
    if (!activePaper) return;
    updateActivePaper({
      cqQuestions: [
        ...activePaper.cqQuestions,
        createBlankCq(activePaper.languageMode),
      ],
    });
  };

  const handleUpdateCqStimulus = (cqId: string, stimulus: string) => {
    if (!activePaper) return;
    updateActivePaper({
      cqQuestions: activePaper.cqQuestions.map((c) =>
        c.id === cqId ? { ...c, stimulus } : c
      ),
    });
  };

  const handleUpdateCqSub = (
    cqId: string,
    subIdx: number,
    patch: { label?: string; prompt?: string; marks?: number }
  ) => {
    if (!activePaper) return;
    updateActivePaper({
      cqQuestions: activePaper.cqQuestions.map((c) => {
        if (c.id !== cqId) return c;
        const nextSubs = c.subQuestions.map((sq, idx) =>
          idx === subIdx ? { ...sq, ...patch } : sq
        );
        return { ...c, subQuestions: nextSubs };
      }),
    });
  };

  const handleAddCqSubPart = (cqId: string) => {
    if (!activePaper) return;
    const labels = activePaper.languageMode === 'bn' ? BN_CQ_LABELS : EN_CQ_LABELS;
    updateActivePaper({
      cqQuestions: activePaper.cqQuestions.map((c) => {
        if (c.id !== cqId) return c;
        const nextLabel =
          labels[c.subQuestions.length] ??
          String.fromCharCode(97 + c.subQuestions.length);
        return {
          ...c,
          subQuestions: [
            ...c.subQuestions,
            { label: nextLabel, prompt: '', marks: 2 },
          ],
        };
      }),
    });
  };

  const handleRemoveCqSubPart = (cqId: string, subIdx: number) => {
    if (!activePaper) return;
    updateActivePaper({
      cqQuestions: activePaper.cqQuestions.map((c) => {
        if (c.id !== cqId || c.subQuestions.length <= 1) return c;
        return {
          ...c,
          subQuestions: c.subQuestions.filter((_, idx) => idx !== subIdx),
        };
      }),
    });
  };

  const handleMoveCq = (index: number, direction: -1 | 1) => {
    if (!activePaper) return;
    const target = index + direction;
    if (target < 0 || target >= activePaper.cqQuestions.length) return;
    const list = [...activePaper.cqQuestions];
    const [item] = list.splice(index, 1);
    list.splice(target, 0, item);
    updateActivePaper({ cqQuestions: list });
  };

  const handleDeleteCq = (cqId: string) => {
    if (!activePaper) return;
    updateActivePaper({
      cqQuestions: activePaper.cqQuestions.filter((c) => c.id !== cqId),
    });
  };

  // Totals
  const totals = useMemo(() => {
    if (!activePaper) return { mcqMarks: 0, cqMarks: 0, totalMarks: 0 };
    const showMcq =
      activePaper.paperType === 'mcq' || activePaper.paperType === 'both';
    const showCq =
      activePaper.paperType === 'cq' || activePaper.paperType === 'both';
    const mcqMarks = showMcq
      ? activePaper.mcqQuestions.reduce(
          (sum, q) => sum + Math.max(0, Number(q.marks) || 0),
          0
        )
      : 0;
    const cqMarks = showCq
      ? activePaper.cqQuestions.reduce(
          (sum, cq) =>
            sum +
            cq.subQuestions.reduce(
              (s, sq) => s + Math.max(0, Number(sq.marks) || 0),
              0
            ),
          0
        )
      : 0;
    return { mcqMarks, cqMarks, totalMarks: mcqMarks + cqMarks };
  }, [activePaper]);

  const resolvedClassLabel = useMemo(() => {
    if (!activePaper) return '';
    if (activePaper.classId === 'custom') {
      return activePaper.classNameOverride?.trim() || 'Custom Class';
    }
    return (
      classMap.get(activePaper.classId)?.name ||
      activePaper.classNameOverride ||
      'General'
    );
  }, [activePaper, classMap]);

  const optionLabels =
    activePaper?.languageMode === 'bn' ? BN_OPTION_LABELS : EN_OPTION_LABELS;

  const showMcqSection =
    activePaper?.paperType === 'mcq' || activePaper?.paperType === 'both';
  const showCqSection =
    activePaper?.paperType === 'cq' || activePaper?.paperType === 'both';

  const printTextSizeClass =
    printFontSize === 'sm'
      ? 'text-[12px] leading-snug'
      : printFontSize === 'lg'
      ? 'text-[14px] leading-relaxed'
      : 'text-[13px] leading-normal';

  return (
    <div className="space-y-6">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 11mm;
          }
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* Top Header & Primary Actions (Hidden in Print) */}
      <div className="no-print flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <FilePenLine className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Question Maker (MCQ &amp; CQ)
            </h1>
            <p className="text-xs text-slate-500">
              Create, organize, and print exam question papers with Multiple Choice and Creative Questions
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleCreateNewPaper('both')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            New Question Paper
          </button>

          {activePaper && (
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setViewMode('builder')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'builder'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                Builder
              </button>
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'preview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Question Paper
              </button>
              <button
                type="button"
                onClick={() => setViewMode('omr')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'omr'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                OMR Sheet
              </button>
            </div>
          )}

          {activePaper && (viewMode === 'preview' || viewMode === 'omr') && (
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" />
              {viewMode === 'omr' ? 'Print OMR Sheet' : 'Print Question Paper'}
            </button>
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {toastMsg}
        </div>
      )}

      {/* Saved Question Papers Selector Bar (Hidden in Print) */}
      {questionPapers.length > 0 && (
        <div className="no-print rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
              <select
                value={activePaper?.id ?? ''}
                onChange={(e) => setSelectedPaperId(e.target.value)}
                aria-label="Select saved question paper"
                className="min-w-[230px] max-w-md flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900"
              >
                {filteredPapers.map((p) => {
                  const clsLabel =
                    p.classId === 'custom'
                      ? p.classNameOverride || 'Custom'
                      : classMap.get(p.classId)?.name || 'Class';
                  return (
                    <option key={p.id} value={p.id}>
                      {p.title} — {p.subjectName} ({clsLabel})
                    </option>
                  );
                })}
              </select>

              <select
                value={filterClassId}
                onChange={(e) => setFilterClassId(e.target.value)}
                aria-label="Filter saved papers by class"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700"
              >
                <option value="all">All Classes ({questionPapers.length})</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.name}
                  </option>
                ))}
              </select>

              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter saved papers..."
                className="w-44 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900"
              />
            </div>

            {activePaper && (
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                  MCQ: {activePaper.mcqQuestions.length} · CQ: {activePaper.cqQuestions.length} ·{' '}
                  <strong className="text-indigo-700">{totals.totalMarks} Marks</strong>
                </span>
                <button
                  type="button"
                  onClick={handleDuplicatePaper}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={handleDeleteActivePaper}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Empty State */}
      {!activePaper ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <FilePenLine className="h-6 w-6" />
          </div>
          <div className="mx-auto max-w-md space-y-1">
            <h2 className="font-display text-lg font-bold text-slate-900">
              No Question Papers Created Yet
            </h2>
            <p className="text-xs text-slate-500">
              Start building printable Multiple Choice (MCQ) and Creative Question (CQ) papers for any class and subject.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => handleCreateNewPaper('both')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              Create Combined (CQ + MCQ)
            </button>
            <button
              type="button"
              onClick={() => handleCreateNewPaper('mcq', 'omr')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <ListChecks className="h-4 w-4" />
              Board OMR Sheet
            </button>
            <button
              type="button"
              onClick={() => handleCreateNewPaper('mcq')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <ListChecks className="h-4 w-4 text-emerald-600" />
              MCQ Only Paper
            </button>
            <button
              type="button"
              onClick={() => handleCreateNewPaper('cq')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <PenTool className="h-4 w-4 text-amber-600" />
              CQ Only Paper
            </button>
          </div>
        </div>
      ) : viewMode === 'builder' ? (
        /* ==================== BUILDER MODE ==================== */
        <div className="space-y-6">
          {/* Paper Header Settings */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Question Paper Header &amp; Configuration
                </h2>
                <p className="text-xs text-slate-500">
                  Changes save automatically as you type
                </p>
              </div>

              {exams.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500">Load from Exam:</span>
                  <select
                    value=""
                    onChange={(e) => handleApplyExamPreset(e.target.value)}
                    aria-label="Prefill from existing exam"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                  >
                    <option value="">Choose an exam...</option>
                    {exams.map((ex) => (
                      <option key={ex.id} value={ex.id}>
                        {ex.name} ({ex.academicYear})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Exam / Paper Title *
                </label>
                <input
                  type="text"
                  value={activePaper.title}
                  onChange={(e) => updateActivePaper({ title: e.target.value })}
                  placeholder="e.g. Half-Yearly Examination 2026"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Question Format *
                </label>
                <select
                  value={activePaper.paperType}
                  onChange={(e) =>
                    updateActivePaper({
                      paperType: e.target.value as QuestionPaperType,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="both">Combined (MCQ + CQ)</option>
                  <option value="mcq">MCQ Only</option>
                  <option value="cq">CQ (Creative) Only</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Numbering / Option Style
                </label>
                <select
                  value={activePaper.languageMode}
                  onChange={(e) =>
                    handleLanguageChange(e.target.value as QuestionPaperLanguage)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="en">English (1, 2 · a-d · A-D)</option>
                  <option value="bn">Bangla (১, ২ · ক-ঘ)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class
                </label>
                <select
                  value={activePaper.classId}
                  onChange={(e) =>
                    updateActivePaper({
                      classId: e.target.value,
                      classNameOverride:
                        e.target.value === 'custom'
                          ? activePaper.classNameOverride || 'Class XI'
                          : undefined,
                    })
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                  <option value="custom">Custom Class Name</option>
                </select>
              </div>

              {activePaper.classId === 'custom' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Custom Class Name
                  </label>
                  <input
                    type="text"
                    value={activePaper.classNameOverride ?? ''}
                    onChange={(e) =>
                      updateActivePaper({ classNameOverride: e.target.value })
                    }
                    placeholder="e.g. HSC 2nd Year"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subject Name *
                </label>
                <input
                  type="text"
                  value={activePaper.subjectName}
                  onChange={(e) =>
                    updateActivePaper({ subjectName: e.target.value })
                  }
                  placeholder="e.g. Biology 1st Paper"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Subject Code
                </label>
                <input
                  type="text"
                  value={activePaper.subjectCode ?? ''}
                  onChange={(e) =>
                    updateActivePaper({ subjectCode: e.target.value })
                  }
                  placeholder="e.g. 178"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Session / Academic Year
                </label>
                <input
                  type="text"
                  value={activePaper.academicYear}
                  onChange={(e) =>
                    updateActivePaper({ academicYear: e.target.value })
                  }
                  placeholder="2026-2027"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Time / Duration
                </label>
                <input
                  type="text"
                  value={activePaper.durationText}
                  onChange={(e) =>
                    updateActivePaper({ durationText: e.target.value })
                  }
                  placeholder="e.g. 2 Hours 30 Minutes"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Set Code (Optional)
                </label>
                <input
                  type="text"
                  value={activePaper.setCode ?? ''}
                  onChange={(e) => updateActivePaper({ setCode: e.target.value })}
                  placeholder="e.g. Set - A / সেট - ক"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Exam Date (Optional)
                </label>
                <input
                  type="date"
                  value={activePaper.examDate ?? ''}
                  onChange={(e) =>
                    updateActivePaper({ examDate: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                General Instructions (Shown under header)
              </label>
              <input
                type="text"
                value={activePaper.instructions ?? ''}
                onChange={(e) =>
                  updateActivePaper({ instructions: e.target.value })
                }
                placeholder="e.g. Answer all questions clearly. Figures in the right margin indicate full marks."
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </section>

          {/* ==================== MCQ BUILDER ==================== */}
          {showMcqSection && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <ListChecks className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      MCQ Questions ({activePaper.mcqQuestions.length} ·{' '}
                      <span className="font-mono tabular-nums text-emerald-700">
                        {totals.mcqMarks} Marks
                      </span>
                      )
                    </h3>
                    <p className="text-xs text-slate-500">
                      Add multiple-choice questions and optionally mark the correct option for the answer key
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleAddMcq(1)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add MCQ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddMcq(5)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    +5 MCQs
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    MCQ Section Heading
                  </label>
                  <input
                    type="text"
                    value={activePaper.mcqSectionTitle ?? ''}
                    onChange={(e) =>
                      updateActivePaper({ mcqSectionTitle: e.target.value })
                    }
                    placeholder="Part A: Multiple Choice Questions (MCQ)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Print Column Layout for MCQ
                  </label>
                  <select
                    value={activePaper.mcqColumns ?? 2}
                    onChange={(e) =>
                      updateActivePaper({
                        mcqColumns: Number(e.target.value) === 1 ? 1 : 2,
                      })
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                  >
                    <option value={2}>2 Columns (Compact Exam Sheet)</option>
                    <option value={1}>1 Column (Single Wide List)</option>
                  </select>
                </div>
              </div>

              {activePaper.mcqQuestions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                  No MCQ questions added yet. Click &ldquo;Add MCQ&rdquo; above to begin.
                </div>
              ) : (
                <div className="space-y-3">
                  {activePaper.mcqQuestions.map((mcq, qIdx) => (
                    <div
                      key={mcq.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-1 items-start gap-2.5 min-w-0">
                          <span className="mt-2 font-mono text-xs font-bold text-indigo-700 tabular-nums shrink-0">
                            {toLocalizedNumber(qIdx + 1, activePaper.languageMode)}.
                          </span>
                          <textarea
                            rows={2}
                            value={mcq.question}
                            onChange={(e) =>
                              handleUpdateMcq(mcq.id, { question: e.target.value })
                            }
                            placeholder="Write the MCQ question stem here..."
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <label className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600">
                            <span>Mark</span>
                            <input
                              type="number"
                              min={0}
                              max={20}
                              value={mcq.marks}
                              onChange={(e) =>
                                handleUpdateMcq(mcq.id, {
                                  marks: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-10 text-center font-mono font-bold text-slate-900 focus:outline-none"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => handleMoveMcq(qIdx, -1)}
                            disabled={qIdx === 0}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                            aria-label="Move MCQ up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveMcq(qIdx, 1)}
                            disabled={qIdx === activePaper.mcqQuestions.length - 1}
                            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                            aria-label="Move MCQ down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMcq(mcq.id)}
                            className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-500 hover:bg-rose-50"
                            aria-label="Delete MCQ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 pl-6 sm:grid-cols-2">
                        {mcq.options.map((optVal, optIdx) => {
                          const isCorrect = mcq.correctIndex === optIdx;
                          return (
                            <div key={optIdx} className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateMcq(mcq.id, {
                                    correctIndex: isCorrect ? undefined : optIdx,
                                  })
                                }
                                title="Mark as correct answer (optional for Answer Key)"
                                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border text-xs font-bold transition-colors ${
                                  isCorrect
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-300 bg-white text-slate-700 hover:border-emerald-400'
                                }`}
                              >
                                {isCorrect ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  optionLabels[optIdx]
                                )}
                              </button>
                              <input
                                type="text"
                                value={optVal}
                                onChange={(e) =>
                                  handleUpdateMcqOption(mcq.id, optIdx, e.target.value)
                                }
                                placeholder={`Option ${optionLabels[optIdx]}`}
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-xs text-slate-900 ${
                                  isCorrect
                                    ? 'border-emerald-300 bg-emerald-50/40'
                                    : 'border-slate-200 bg-white'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* ==================== CQ (CREATIVE QUESTION) BUILDER ==================== */}
          {showCqSection && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                    <PenTool className="h-4 w-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Creative Questions / CQ ({activePaper.cqQuestions.length} ·{' '}
                      <span className="font-mono tabular-nums text-amber-700">
                        {totals.cqMarks} Marks
                      </span>
                      )
                    </h3>
                    <p className="text-xs text-slate-500">
                      Each Creative Question includes a stimulus passage (উদ্দীপক) and sub-questions with marks
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAddCq}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Creative Question (CQ)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    CQ Section Heading
                  </label>
                  <input
                    type="text"
                    value={activePaper.cqSectionTitle ?? ''}
                    onChange={(e) =>
                      updateActivePaper({ cqSectionTitle: e.target.value })
                    }
                    placeholder="Part B: Creative Questions (CQ)"
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    CQ Answering Instruction
                  </label>
                  <input
                    type="text"
                    value={activePaper.cqInstruction ?? ''}
                    onChange={(e) =>
                      updateActivePaper({ cqInstruction: e.target.value })
                    }
                    placeholder="e.g. Answer any 5 questions out of 8."
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>

              {activePaper.cqQuestions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
                  No Creative Questions added yet. Click &ldquo;Add Creative Question (CQ)&rdquo; above.
                </div>
              ) : (
                <div className="space-y-4">
                  {activePaper.cqQuestions.map((cq, cqIdx) => {
                    const cqTotal = cq.subQuestions.reduce(
                      (sum, sq) => sum + Math.max(0, Number(sq.marks) || 0),
                      0
                    );
                    return (
                      <div
                        key={cq.id}
                        className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            CQ #{toLocalizedNumber(cqIdx + 1, activePaper.languageMode)} · Total{' '}
                            <span className="text-amber-700 tabular-nums">
                              {cqTotal} Marks
                            </span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleAddCqSubPart(cq.id)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              + Sub-Question
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveCq(cqIdx, -1)}
                              disabled={cqIdx === 0}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                              aria-label="Move CQ up"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveCq(cqIdx, 1)}
                              disabled={cqIdx === activePaper.cqQuestions.length - 1}
                              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
                              aria-label="Move CQ down"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCq(cq.id)}
                              className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-500 hover:bg-rose-50"
                              aria-label="Delete CQ"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                            Stimulus / Stem (উদ্দীপক)
                          </label>
                          <textarea
                            rows={3}
                            value={cq.stimulus}
                            onChange={(e) =>
                              handleUpdateCqStimulus(cq.id, e.target.value)
                            }
                            placeholder="Write the scenario, passage, equation, or stem (উদ্দীপক) here..."
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                          />
                        </div>

                        <div className="space-y-2">
                          {cq.subQuestions.map((sq, subIdx) => (
                            <div
                              key={subIdx}
                              className="flex items-start gap-2"
                            >
                              <input
                                type="text"
                                value={sq.label}
                                onChange={(e) =>
                                  handleUpdateCqSub(cq.id, subIdx, {
                                    label: e.target.value,
                                  })
                                }
                                aria-label="Sub-question label"
                                className="w-10 shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center text-xs font-bold text-slate-800"
                              />
                              <input
                                type="text"
                                value={sq.prompt}
                                onChange={(e) =>
                                  handleUpdateCqSub(cq.id, subIdx, {
                                    prompt: e.target.value,
                                  })
                                }
                                placeholder={`Sub-question (${sq.label})`}
                                className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900"
                              />
                              <input
                                type="number"
                                min={0}
                                max={20}
                                value={sq.marks}
                                onChange={(e) =>
                                  handleUpdateCqSub(cq.id, subIdx, {
                                    marks: Math.max(
                                      0,
                                      Number(e.target.value) || 0
                                    ),
                                  })
                                }
                                aria-label="Sub-question marks"
                                className="w-14 shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-center font-mono text-xs font-bold text-slate-900 tabular-nums"
                              />
                              {cq.subQuestions.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRemoveCqSubPart(cq.id, subIdx)
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                  aria-label="Remove sub-question"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        /* ==================== PRINT PREVIEW & BOARD OMR MODE ==================== */
        (() => {
          const mcqCount = activePaper.mcqQuestions.length;
          const resolvedOmrCount =
            omrCountMode === 'auto'
              ? Math.max(mcqCount, 25)
              : Number(omrCountMode);
          const showQuestionPaperDoc = viewMode === 'preview';
          const showBoardOmrSheet =
            viewMode === 'omr' ||
            (viewMode === 'preview' && attachOmrToPaper && showMcqSection);
          const isBn = activePaper.languageMode === 'bn';
          const digitsList = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

          // Split OMR rows cleanly into vertical columns (10 items/col up to 40, or 15 items/col for 41+)
          const rowsPerOmrCol = resolvedOmrCount > 40 ? 15 : 10;
          const omrColumns: number[][] = [];
          for (let start = 0; start < resolvedOmrCount; start += rowsPerOmrCol) {
            const col: number[] = [];
            for (
              let idx = start;
              idx < Math.min(start + rowsPerOmrCol, resolvedOmrCount);
              idx += 1
            ) {
              col.push(idx + 1);
            }
            omrColumns.push(col);
          }

          return (
            <div className="space-y-6">
              {/* Print Options Bar (Hidden in Print) */}
              <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs text-slate-700">
                <div className="flex flex-wrap items-center gap-4">
                  {viewMode === 'omr' && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-800">
                      <ListChecks className="h-3.5 w-3.5" />
                      Board Exam OMR Sheet Only
                    </span>
                  )}

                  {showBoardOmrSheet && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-500">OMR Bubbles:</span>
                      <select
                        value={omrCountMode}
                        onChange={(e) =>
                          setOmrCountMode(
                            e.target.value as
                              | 'auto'
                              | '15'
                              | '25'
                              | '30'
                              | '40'
                              | '50'
                          )
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                      >
                        <option value="auto">
                          Auto ({Math.max(mcqCount, 25)} Questions)
                        </option>
                        <option value="15">15 Questions</option>
                        <option value="25">25 Questions (HSC Std)</option>
                        <option value="30">30 Questions (SSC/HSC Std)</option>
                        <option value="40">40 Questions</option>
                        <option value="50">50 Questions</option>
                      </select>
                    </div>
                  )}

                  {viewMode === 'omr' && (
                    <>
                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Language:</span>
                        <select
                          value={activePaper.languageMode}
                          onChange={(e) =>
                            handleLanguageChange(
                              e.target.value as QuestionPaperLanguage
                            )
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                        >
                          <option value="en">English (A-D)</option>
                          <option value="bn">Bangla (ক-ঘ)</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Sub Code:</span>
                        <input
                          type="text"
                          value={activePaper.subjectCode ?? ''}
                          onChange={(e) =>
                            updateActivePaper({ subjectCode: e.target.value })
                          }
                          placeholder="174"
                          className="w-16 rounded-md border border-slate-200 px-2 py-1 font-mono text-xs font-semibold text-slate-900"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Set:</span>
                        <input
                          type="text"
                          value={activePaper.setCode ?? ''}
                          onChange={(e) =>
                            updateActivePaper({ setCode: e.target.value })
                          }
                          placeholder="Set - A"
                          className="w-20 rounded-md border border-slate-200 px-2 py-1 text-xs font-semibold text-slate-900"
                        />
                      </div>
                    </>
                  )}

                  {viewMode === 'preview' && showMcqSection && (
                    <>
                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={useOmrBubblesOnPaper}
                          onChange={(e) =>
                            setUseOmrBubblesOnPaper(e.target.checked)
                          }
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        <span>Circle Options (OMR Style)</span>
                      </label>

                      <label className="inline-flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          checked={attachOmrToPaper}
                          onChange={(e) => setAttachOmrToPaper(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        <span>Attach OMR Sheet (Page 2)</span>
                      </label>
                    </>
                  )}

                  <label className="inline-flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={showLogoInPrint}
                      onChange={(e) => setShowLogoInPrint(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                    />
                    <span>College Logo</span>
                  </label>

                  {viewMode === 'preview' && showMcqSection && mcqCount > 0 && (
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={printAnswerKey}
                        onChange={(e) => setPrintAnswerKey(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <span>MCQ Answer Key</span>
                    </label>
                  )}

                  {viewMode === 'preview' && showMcqSection && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">Cols:</span>
                      <select
                        value={activePaper.mcqColumns ?? 2}
                        onChange={(e) =>
                          updateActivePaper({
                            mcqColumns: Number(e.target.value) === 1 ? 1 : 2,
                          })
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                      >
                        <option value={2}>2 Cols</option>
                        <option value={1}>1 Col</option>
                      </select>
                    </div>
                  )}

                  {viewMode === 'preview' && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-500">Size:</span>
                      <select
                        value={printFontSize}
                        onChange={(e) =>
                          setPrintFontSize(e.target.value as 'sm' | 'md' | 'lg')
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800"
                      >
                        <option value="sm">Compact</option>
                        <option value="md">Standard</option>
                        <option value="lg">Large</option>
                      </select>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5" />
                  {viewMode === 'omr' ? 'Print OMR Sheet' : 'Print Now'}
                </button>
              </div>

              {/* PAGE 1: QUESTION PAPER (Board Style with OMR Circles or Standard) */}
              {showQuestionPaperDoc && (
                <article
                  className={`mx-auto max-w-[820px] rounded-2xl border border-slate-300 bg-white p-8 text-slate-950 shadow-xs print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none ${printTextSizeClass}`}
                >
                  {/* Official Board-Style Exam Header */}
                  <header className="border-b-2 border-slate-950 pb-3">
                    {useOmrBubblesOnPaper && showMcqSection && (
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {isBn ? 'রোল নম্বর:' : 'Roll No:'}
                          </span>
                          <div className="flex">
                            {Array.from({ length: 6 }).map((_, i) => (
                              <span
                                key={i}
                                className="inline-block h-5 w-5 border border-slate-900 -ml-[1px] first:ml-0"
                              />
                            ))}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">
                            {isBn ? 'বিষয় কোড:' : 'Sub Code:'}
                          </span>
                          <span className="border border-slate-900 px-2 py-0.5 font-mono font-bold tracking-widest">
                            {activePaper.subjectCode || '___'}
                          </span>
                          {activePaper.setCode && (
                            <span className="border-2 border-slate-950 px-2.5 py-0.5 font-mono font-extrabold uppercase">
                              {activePaper.setCode}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col items-center text-center">
                      {showLogoInPrint && settings.logoUrl && (
                        <img
                          src={settings.logoUrl}
                          alt={settings.collegeName}
                          className="mb-1.5 h-12 w-12 object-contain"
                        />
                      )}
                      <h2 className="font-display text-xl font-extrabold tracking-tight text-slate-950">
                        {settings.collegeName}
                      </h2>
                      {settings.address && (
                        <p className="text-[11px] text-slate-600">
                          {settings.address}
                          {settings.eiinCode ? ` · ${settings.eiinCode}` : ''}
                        </p>
                      )}
                    </div>

                    <p className="mt-2 text-center text-base font-bold text-slate-950">
                      {activePaper.title || 'Examination'}
                      {activePaper.academicYear
                        ? ` — ${activePaper.academicYear}`
                        : ''}
                    </p>

                    <p className="mt-0.5 text-center text-sm font-bold text-slate-900">
                      {isBn ? 'শ্রেণি:' : 'Class:'} {resolvedClassLabel} ·{' '}
                      {isBn ? 'বিষয়:' : 'Subject:'} {activePaper.subjectName}
                      {activePaper.subjectCode
                        ? ` (${isBn ? 'কোড' : 'Code'}: ${activePaper.subjectCode})`
                        : ''}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-400 pt-2 text-xs font-bold text-slate-950">
                      <span>
                        {isBn ? 'সময়:' : 'Time:'} {activePaper.durationText || '—'}
                      </span>
                      {!useOmrBubblesOnPaper && activePaper.setCode && (
                        <span className="border border-slate-900 px-2.5 py-0.5 font-mono">
                          {activePaper.setCode}
                        </span>
                      )}
                      <span className="font-mono tabular-nums">
                        {isBn ? 'পূর্ণমান:' : 'Full Marks:'}{' '}
                        {toLocalizedNumber(
                          totals.totalMarks,
                          activePaper.languageMode
                        )}
                      </span>
                    </div>

                    {activePaper.instructions?.trim() && (
                      <p className="mt-2 border-t border-dotted border-slate-300 pt-1.5 text-center text-[11px] font-medium italic text-slate-800">
                        [{activePaper.instructions.trim()}]
                      </p>
                    )}
                  </header>

                  {/* Printable MCQ Section */}
                  {showMcqSection && (
                    <section className="mt-4">
                      <div className="mb-3 flex items-baseline justify-between border-b border-slate-800 pb-1">
                        <h3 className="text-sm font-extrabold text-slate-950">
                          {activePaper.mcqSectionTitle?.trim() ||
                            (isBn
                              ? 'বহুনির্বাচনি অভীক্ষা (MCQ)'
                              : 'Multiple Choice Questions (MCQ)')}
                        </h3>
                        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {isBn ? 'মান:' : 'Marks:'}{' '}
                          {toLocalizedNumber(
                            totals.mcqMarks,
                            activePaper.languageMode
                          )}
                        </span>
                      </div>

                      {mcqCount === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-400">
                          No MCQ questions added.
                        </p>
                      ) : (
                        <div
                          className={`grid gap-x-6 gap-y-3 ${
                            (activePaper.mcqColumns ?? 2) === 2
                              ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
                              : 'grid-cols-1'
                          }`}
                        >
                          {activePaper.mcqQuestions.map((mcq, qIdx) => (
                            <div
                              key={mcq.id}
                              className="break-inside-avoid border-b border-dotted border-slate-200 pb-2"
                            >
                              <p className="font-semibold text-slate-950">
                                <span className="mr-1.5 font-mono font-bold">
                                  {toLocalizedNumber(
                                    qIdx + 1,
                                    activePaper.languageMode
                                  )}
                                  .
                                </span>
                                {mcq.question.trim() ||
                                  '________________________'}
                              </p>
                              <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 pl-4 text-[0.92em] text-slate-950">
                                {mcq.options.map((opt, optIdx) => (
                                  <p
                                    key={optIdx}
                                    className="flex items-center gap-1.5 min-w-0"
                                  >
                                    {useOmrBubblesOnPaper ? (
                                      <span className="inline-flex h-[17px] w-[17px] shrink-0 items-center justify-center rounded-full border border-slate-950 text-[9px] font-bold leading-none">
                                        {optionLabels[optIdx]}
                                      </span>
                                    ) : (
                                      <span className="shrink-0 font-semibold">
                                        ({optionLabels[optIdx]})
                                      </span>
                                    )}
                                    <span className="truncate">
                                      {opt.trim() || '________'}
                                    </span>
                                  </p>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}

                  {/* Printable CQ Section */}
                  {showCqSection && (
                    <section className="mt-6">
                      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-1">
                        <div>
                          <h3 className="text-sm font-extrabold text-slate-950">
                            {activePaper.cqSectionTitle?.trim() ||
                              'Creative Questions (CQ)'}
                          </h3>
                          {activePaper.cqInstruction?.trim() && (
                            <p className="text-[11px] font-medium italic text-slate-700">
                              {activePaper.cqInstruction.trim()}
                            </p>
                          )}
                        </div>
                        <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                          {isBn ? 'মান:' : 'Marks:'}{' '}
                          {toLocalizedNumber(
                            totals.cqMarks,
                            activePaper.languageMode
                          )}
                        </span>
                      </div>

                      {activePaper.cqQuestions.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-400">
                          No Creative Questions added.
                        </p>
                      ) : (
                        <div className="space-y-4">
                          {activePaper.cqQuestions.map((cq, cqIdx) => (
                            <div
                              key={cq.id}
                              className="break-inside-avoid space-y-1.5 border-b border-slate-200 pb-3 last:border-b-0"
                            >
                              <div className="flex items-start gap-2">
                                <span className="font-mono font-bold text-slate-950 shrink-0">
                                  {toLocalizedNumber(
                                    cqIdx + 1,
                                    activePaper.languageMode
                                  )}
                                  .
                                </span>
                                <p className="whitespace-pre-line font-medium text-slate-950">
                                  {cq.stimulus.trim() ||
                                    '________________________'}
                                </p>
                              </div>

                              <div className="space-y-1 pl-5">
                                {cq.subQuestions.map((sq, subIdx) => (
                                  <div
                                    key={subIdx}
                                    className="flex items-baseline justify-between gap-4"
                                  >
                                    <p className="text-slate-900">
                                      <span className="mr-1.5 font-semibold">
                                        ({sq.label})
                                      </span>
                                      {sq.prompt.trim() ||
                                        '________________________'}
                                    </p>
                                    <span className="shrink-0 font-mono text-xs font-bold text-slate-800 tabular-nums">
                                      {toLocalizedNumber(
                                        sq.marks,
                                        activePaper.languageMode
                                      )}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  )}
                </article>
              )}

              {/* PAGE 2 (OR STANDALONE): OFFICIAL BOARD EXAM OMR ANSWER SHEET */}
              {showBoardOmrSheet && (
                <article
                  className={`mx-auto max-w-[820px] rounded-2xl border border-slate-300 bg-white p-6 text-slate-950 shadow-xs print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none ${
                    showQuestionPaperDoc ? 'print:break-before-page' : ''
                  }`}
                >
                  {/* Optical Scanner Corner Timing Marks + Official Double Frame */}
                  <div className="relative border-2 border-slate-950 p-4">
                    {/* Corner Optical Alignment Marks */}
                    <span className="absolute top-1.5 left-1.5 h-3 w-3 bg-slate-950" />
                    <span className="absolute top-1.5 right-1.5 h-3 w-3 bg-slate-950" />
                    <span className="absolute bottom-1.5 left-1.5 h-3 w-3 bg-slate-950" />
                    <span className="absolute bottom-1.5 right-1.5 h-3 w-3 bg-slate-950" />

                    {/* OMR Top Header */}
                    <div className="border-b-2 border-slate-950 px-5 pb-2.5 text-center">
                      <div className="flex items-center justify-center gap-3">
                        {showLogoInPrint && settings.logoUrl && (
                          <img
                            src={settings.logoUrl}
                            alt={settings.collegeName}
                            className="h-10 w-10 object-contain"
                          />
                        )}
                        <div>
                          <h2 className="font-display text-lg font-extrabold tracking-tight text-slate-950 uppercase">
                            {settings.collegeName}
                          </h2>
                          <p className="text-[11px] font-bold tracking-wider text-slate-900 uppercase">
                            {isBn
                              ? 'বহুনির্বাচনি অভীক্ষার উত্তরপত্র (OMR Sheet)'
                              : 'Multiple Choice Question (MCQ) — OMR Answer Sheet'}
                          </p>
                        </div>
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-800">
                        {activePaper.title} ({activePaper.academicYear}) ·{' '}
                        {resolvedClassLabel} · {activePaper.subjectName}
                        {activePaper.subjectCode
                          ? ` (${activePaper.subjectCode})`
                          : ''}
                      </p>
                    </div>

                    {/* OMR Instructions Strip (Correct vs Wrong Bubble Guide) */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border border-slate-800 bg-slate-50 px-3 py-1.5 text-[10px] print:bg-slate-50">
                      <span className="font-semibold text-slate-900">
                        {isBn
                          ? 'নির্দেশনা: কালো বলপয়েন্ট কলম দিয়ে সঠিক বৃত্তটি সম্পূর্ণ ভরাট করুন। উত্তরপত্র ভাঁজ বা দাগ দিবেন না।'
                          : 'Instructions: Use a BLACK ballpoint pen only. Fill the circle completely. Do not fold or put stray marks.'}
                      </span>
                      <div className="flex items-center gap-3 font-bold text-slate-900">
                        <span className="inline-flex items-center gap-1">
                          {isBn ? 'সঠিক:' : 'Correct:'}
                          <span className="inline-block h-3.5 w-3.5 rounded-full bg-slate-950" />
                        </span>
                        <span className="inline-flex items-center gap-1">
                          {isBn ? 'ভুল:' : 'Wrong:'}
                          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-950 text-[8px]">
                            ✓
                          </span>
                          <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-slate-950 text-[8px]">
                            ✕
                          </span>
                        </span>
                      </div>
                    </div>

                    {/* Upper Board OMR Matrix: Roll No, Student/Reg ID, Subject Code, Set Code + Candidate Details */}
                    <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12 print:grid-cols-12">
                      {/* Left 7 Cols: Roll, Student ID, Subject Code, Set Code Bubbles */}
                      <div className="grid grid-cols-12 gap-2 md:col-span-7 print:col-span-7">
                        {/* Roll No (6 digits) */}
                        <div className="col-span-5 border border-slate-900 p-1.5">
                          <p className="border-b border-slate-800 pb-0.5 text-center text-[10px] font-extrabold text-slate-950 uppercase">
                            {isBn ? 'রোল নম্বর (Roll No)' : 'Roll Number'}
                          </p>
                          <div className="mt-1 grid grid-cols-6 gap-0.5">
                            {Array.from({ length: 6 }).map((_, colIdx) => (
                              <div
                                key={colIdx}
                                className="flex flex-col items-center gap-[3px]"
                              >
                                <div className="h-5 w-full border border-slate-900 bg-white" />
                                {digitsList.map((d) => (
                                  <span
                                    key={d}
                                    className="flex h-[15px] w-[15px] items-center justify-center rounded-full border border-slate-800 font-mono text-[8px] font-bold text-slate-900"
                                  >
                                    {isBn ? toLocalizedNumber(Number(d), 'bn') : d}
                                  </span>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Registration / Student ID (5 digits) */}
                        <div className="col-span-4 border border-slate-900 p-1.5">
                          <p className="border-b border-slate-800 pb-0.5 text-center text-[10px] font-extrabold text-slate-950 uppercase">
                            {isBn ? 'আইডি / রেজিঃ' : 'ID / Reg. No'}
                          </p>
                          <div className="mt-1 grid grid-cols-5 gap-0.5">
                            {Array.from({ length: 5 }).map((_, colIdx) => (
                              <div
                                key={colIdx}
                                className="flex flex-col items-center gap-[3px]"
                              >
                                <div className="h-5 w-full border border-slate-900 bg-white" />
                                {digitsList.map((d) => (
                                  <span
                                    key={d}
                                    className="flex h-[15px] w-[15px] items-center justify-center rounded-full border border-slate-800 font-mono text-[8px] font-bold text-slate-900"
                                  >
                                    {isBn ? toLocalizedNumber(Number(d), 'bn') : d}
                                  </span>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Subject Code (3 digits) */}
                        <div className="col-span-3 border border-slate-900 p-1.5">
                          <p className="border-b border-slate-800 pb-0.5 text-center text-[10px] font-extrabold text-slate-950 uppercase">
                            {isBn ? 'বিষয় কোড' : 'Sub. Code'}
                          </p>
                          <div className="mt-1 grid grid-cols-3 gap-0.5">
                            {Array.from({ length: 3 }).map((_, colIdx) => {
                              const codeChar =
                                activePaper.subjectCode?.trim()[colIdx] ?? '';
                              return (
                                <div
                                  key={colIdx}
                                  className="flex flex-col items-center gap-[3px]"
                                >
                                  <div className="flex h-5 w-full items-center justify-center border border-slate-900 bg-white font-mono text-[10px] font-extrabold text-slate-900">
                                    {codeChar}
                                  </div>
                                  {digitsList.map((d) => {
                                    const preFilled = codeChar === d;
                                    return (
                                      <span
                                        key={d}
                                        className={`flex h-[15px] w-[15px] items-center justify-center rounded-full border border-slate-800 font-mono text-[8px] font-bold ${
                                          preFilled
                                            ? 'bg-slate-950 text-white'
                                            : 'text-slate-900'
                                        }`}
                                      >
                                        {isBn
                                          ? toLocalizedNumber(Number(d), 'bn')
                                          : d}
                                      </span>
                                    );
                                  })}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Right 5 Cols: Set Code, Examinee Details & Signatures */}
                      <div className="flex flex-col justify-between gap-2 md:col-span-5 print:col-span-5">
                        {/* Set Code Selector Matrix */}
                        <div className="border border-slate-900 p-2">
                          <div className="flex items-center justify-between border-b border-slate-800 pb-1">
                            <span className="text-[10px] font-extrabold uppercase text-slate-950">
                              {isBn ? 'প্রশ্নপত্রের সেট কোড' : 'Question Set Code'}
                            </span>
                            {activePaper.setCode && (
                              <span className="font-mono text-[10px] font-bold text-slate-800">
                                {activePaper.setCode}
                              </span>
                            )}
                          </div>
                          <div className="mt-2 flex items-center justify-around">
                            {optionLabels.map((lbl) => (
                              <div
                                key={lbl}
                                className="flex flex-col items-center gap-1"
                              >
                                <span className="text-[10px] font-bold text-slate-800">
                                  {lbl}
                                </span>
                                <span className="flex h-5 w-5 items-center justify-center rounded-full border-2 border-slate-950 text-[9px] font-bold">
                                  {lbl}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Examinee Info & Verification Box */}
                        <div className="flex-1 space-y-2 border border-slate-900 p-2.5 text-[10px]">
                          <div className="flex items-end gap-1">
                            <span className="shrink-0 font-bold text-slate-800">
                              {isBn ? 'পরীক্ষার্থীর নাম:' : 'Examinee Name:'}
                            </span>
                            <span className="flex-1 border-b border-dotted border-slate-600" />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-end gap-1">
                              <span className="shrink-0 font-bold text-slate-800">
                                {isBn ? 'শ্রেণি ও শাখা:' : 'Class & Sec:'}
                              </span>
                              <span className="flex-1 border-b border-dotted border-slate-600" />
                            </div>
                            <div className="flex items-end gap-1">
                              <span className="shrink-0 font-bold text-slate-800">
                                {isBn ? 'কক্ষ নং:' : 'Room No:'}
                              </span>
                              <span className="flex-1 border-b border-dotted border-slate-600" />
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex items-end gap-1">
                              <span className="shrink-0 font-bold text-slate-800">
                                {isBn ? 'তারিখ:' : 'Date:'}
                              </span>
                              <span className="flex-1 border-b border-dotted border-slate-600 font-mono text-[9px]">
                                {activePaper.examDate || ''}
                              </span>
                            </div>
                            <div className="flex items-end gap-1">
                              <span className="shrink-0 font-bold text-slate-800">
                                {isBn ? 'প্রাপ্ত নম্বর:' : 'Marks Obtained:'}
                              </span>
                              <span className="flex-1 border-b border-slate-800" />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-3 pt-4 text-center">
                            <div>
                              <div className="border-t border-slate-800 pt-0.5 font-bold text-slate-800">
                                {isBn ? 'পরীক্ষার্থীর স্বাক্ষর' : 'Examinee Signature'}
                              </div>
                            </div>
                            <div>
                              <div className="border-t border-slate-800 pt-0.5 font-bold text-slate-800">
                                {isBn ? 'কক্ষ পরিদর্শকের স্বাক্ষর' : 'Invigilator Signature'}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* OMR MCQ Answer Bubble Grid */}
                    <div className="mt-3 border border-slate-950 p-2.5">
                      <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1">
                        <span className="text-[11px] font-extrabold tracking-wider text-slate-950 uppercase">
                          {isBn
                            ? 'উত্তরমালা / বৃত্ত ভরাট অংশ (ANSWER GRID)'
                            : 'Answer Grid — Fill One Circle Per Question'}
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-800 tabular-nums">
                          {isBn ? 'মোট প্রশ্ন:' : 'Total:'}{' '}
                          {toLocalizedNumber(
                            resolvedOmrCount,
                            activePaper.languageMode
                          )}
                        </span>
                      </div>

                      <div
                        className={`grid gap-2.5 ${
                          omrColumns.length >= 4
                            ? 'grid-cols-2 sm:grid-cols-4 print:grid-cols-4'
                            : omrColumns.length === 3
                            ? 'grid-cols-1 sm:grid-cols-3 print:grid-cols-3'
                            : omrColumns.length === 2
                            ? 'grid-cols-1 sm:grid-cols-2 print:grid-cols-2'
                            : 'grid-cols-1'
                        }`}
                      >
                        {omrColumns.map((colNums, cIdx) => (
                          <div
                            key={cIdx}
                            className="border border-slate-800 bg-white"
                          >
                            <div className="grid grid-cols-[30px_1fr] border-b border-slate-800 bg-slate-100 px-1.5 py-1 text-[9px] font-extrabold text-slate-900">
                              <span className="text-center">
                                {isBn ? 'নং' : 'No.'}
                              </span>
                              <div className="grid grid-cols-4 text-center">
                                {optionLabels.map((lbl) => (
                                  <span key={lbl}>{lbl}</span>
                                ))}
                              </div>
                            </div>

                            <div className="divide-y divide-slate-200">
                              {colNums.map((qNum) => (
                                <div
                                  key={qNum}
                                  className="grid grid-cols-[30px_1fr] items-center px-1.5 py-[4.5px]"
                                >
                                  <span className="text-center font-mono text-[10px] font-bold text-slate-900 tabular-nums">
                                    {toLocalizedNumber(
                                      qNum,
                                      activePaper.languageMode
                                    ).padStart(2, isBn ? '০' : '0')}
                                  </span>
                                  <div className="grid grid-cols-4 place-items-center">
                                    {optionLabels.map((lbl) => (
                                      <span
                                        key={lbl}
                                        className="flex h-[18px] w-[18px] items-center justify-center rounded-full border-[1.5px] border-slate-900 text-[9px] font-bold text-slate-900 leading-none"
                                      >
                                        {lbl}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <p className="mt-2 text-center text-[9px] font-semibold text-slate-600">
                      {isBn
                        ? 'সতর্কতা: একাধিক বৃত্ত ভরাট করলে উত্তর বাতিল বলে গণ্য হবে।'
                        : 'Warning: Filling more than one circle for a question will cancel the answer.'}
                    </p>
                  </div>
                </article>
              )}

              {/* Optional MCQ Answer Key Sheet */}
              {viewMode === 'preview' && printAnswerKey && showMcqSection && mcqCount > 0 && (
                <article className="mx-auto max-w-[820px] rounded-2xl border border-slate-300 bg-white p-8 text-slate-950 shadow-xs print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none print:break-before-page">
                  <div className="border-b-2 border-slate-900 pb-2 text-center">
                    <p className="font-display text-base font-extrabold uppercase tracking-wider text-slate-950">
                      MCQ Answer Key (Teacher Reference)
                    </p>
                    <p className="text-xs text-slate-700">
                      {activePaper.title} · {resolvedClassLabel} ·{' '}
                      {activePaper.subjectName}
                      {activePaper.setCode ? ` (${activePaper.setCode})` : ''}
                    </p>
                  </div>

                  <div className="mt-4 grid grid-cols-5 gap-2 sm:grid-cols-8">
                    {activePaper.mcqQuestions.map((mcq, qIdx) => (
                      <div
                        key={mcq.id}
                        className="flex items-center justify-between rounded border border-slate-400 px-2 py-1 text-xs"
                      >
                        <span className="font-mono font-bold text-slate-700">
                          {toLocalizedNumber(
                            qIdx + 1,
                            activePaper.languageMode
                          )}
                          .
                        </span>
                        <span className="font-bold text-slate-950">
                          {typeof mcq.correctIndex === 'number'
                            ? optionLabels[mcq.correctIndex]
                            : '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              )}
            </div>
          );
        })()
      )}
    </div>
  );
}
