import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { BulkAdmitStudentItem } from '../hooks/useCollegeStore';
import {
  CollegeClass,
  FeeRule,
  PaymentMethod,
  Student,
} from '../types/college';
import { formatMoney, resolveFeeRule } from '../utils/formatters';

interface BulkAdmissionModalProps {
  isOpen: boolean;
  classes: CollegeClass[];
  existingStudents: Student[];
  feeRules: FeeRule[];
  currencySymbol: string;
  defaultSession: string;
  onClose: () => void;
  onBulkAdmit: (items: BulkAdmitStudentItem[]) => {
    students: Student[];
    invoices: unknown[];
    receipts: unknown[];
  };
}

type TargetFieldKey =
  | 'name'
  | 'fatherName'
  | 'motherName'
  | 'phone'
  | 'guardianPhone'
  | 'email'
  | 'address'
  | 'dateOfBirth'
  | 'gender'
  | 'bloodGroup'
  | 'className'
  | 'section'
  | 'rollNo'
  | 'session'
  | 'admissionDate'
  | 'studentCode'
  | 'discount'
  | 'paidAmount'
  | 'notes';

interface FieldSpec {
  key: TargetFieldKey;
  label: string;
  required?: boolean;
  aliases: string[];
}

const FIELD_SPECS: FieldSpec[] = [
  {
    key: 'name',
    label: 'Student Name',
    required: true,
    aliases: ['studentname', 'name', 'fullname', 'student', 'candidatename'],
  },
  {
    key: 'className',
    label: 'Class / Department',
    aliases: ['class', 'classname', 'classcode', 'department', 'grade', 'std'],
  },
  {
    key: 'section',
    label: 'Section',
    aliases: ['section', 'sec', 'group', 'batch'],
  },
  {
    key: 'rollNo',
    label: 'Roll No',
    aliases: ['roll', 'rollno', 'rollnumber', 'classroll'],
  },
  {
    key: 'studentCode',
    label: 'Student ID / Code',
    aliases: ['studentcode', 'studentid', 'id', 'code', 'regno', 'registrationno'],
  },
  {
    key: 'gender',
    label: 'Gender',
    aliases: ['gender', 'sex'],
  },
  {
    key: 'phone',
    label: 'Student Phone',
    aliases: ['phone', 'mobile', 'phoneno', 'mobileno', 'contact', 'studentphone'],
  },
  {
    key: 'guardianPhone',
    label: 'Guardian Phone',
    aliases: ['guardianphone', 'parentphone', 'fathermobile', 'guardianmobile', 'emergencyphone'],
  },
  {
    key: 'fatherName',
    label: "Father's Name",
    aliases: ['fathername', 'fathersname', 'father', 'guardianname'],
  },
  {
    key: 'motherName',
    label: "Mother's Name",
    aliases: ['mothername', 'mothersname', 'mother'],
  },
  {
    key: 'dateOfBirth',
    label: 'Date of Birth',
    aliases: ['dateofbirth', 'dob', 'birthdate', 'birthday'],
  },
  {
    key: 'bloodGroup',
    label: 'Blood Group',
    aliases: ['bloodgroup', 'blood'],
  },
  {
    key: 'email',
    label: 'Email',
    aliases: ['email', 'emailaddress', 'mail'],
  },
  {
    key: 'address',
    label: 'Address',
    aliases: ['address', 'presentaddress', 'homeaddress', 'village'],
  },
  {
    key: 'session',
    label: 'Academic Session',
    aliases: ['session', 'academicyear', 'year'],
  },
  {
    key: 'admissionDate',
    label: 'Admission Date',
    aliases: ['admissiondate', 'admitdate', 'joiningdate', 'date'],
  },
  {
    key: 'discount',
    label: 'Fee Discount',
    aliases: ['discount', 'waiver', 'scholarship'],
  },
  {
    key: 'paidAmount',
    label: 'Initial Paid Amount',
    aliases: ['paidamount', 'paid', 'initialpaid', 'amountpaid', 'payment'],
  },
  {
    key: 'notes',
    label: 'Notes',
    aliases: ['notes', 'remarks', 'note', 'comment'],
  },
];

type PaymentModeOption = 'due' | 'full' | 'csv_paid';

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function getDefaultDueIso(): string {
  const dt = new Date(Date.now() + 10 * 86_400_000);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

function normalizeHeaderKey(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function stringifyCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return String(val).trim();
}

function normalizePhoneCell(val: unknown): string {
  const raw = stringifyCell(val);
  if (!raw) return '';
  // Excel often strips leading zero from 11-digit BD mobile numbers like 01711223344
  if (/^1[3-9]\d{8}$/.test(raw)) {
    return `0${raw}`;
  }
  return raw;
}

function normalizeDateCell(val: unknown, fallbackIso: string): string {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return `${val.getFullYear()}-${String(val.getMonth() + 1).padStart(2, '0')}-${String(
      val.getDate()
    ).padStart(2, '0')}`;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 20000 && val < 90000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(
        2,
        '0'
      )}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = stringifyCell(val);
  if (!str) return fallbackIso;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const yr = dmy[3];
    // Treat DD/MM/YYYY when first > 12, otherwise DD/MM/YYYY default for local format
    const day = first > 12 || second <= 12 ? first : second;
    const month = first > 12 || second <= 12 ? second : first;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${yr}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const parsedMs = Date.parse(str);
  if (!Number.isNaN(parsedMs)) {
    const dt = new Date(parsedMs);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
  }
  return fallbackIso;
}

function normalizeGender(val: string): 'Male' | 'Female' | 'Other' {
  const clean = val.trim().toLowerCase();
  if (clean === 'f' || clean === 'female' || clean === 'girl' || clean === 'women') {
    return 'Female';
  }
  if (clean === 'o' || clean === 'other') {
    return 'Other';
  }
  return 'Male';
}

function parseNumeric(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const cleaned = stringifyCell(val).replace(/[^0-9.-]/g, '');
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function BulkAdmissionModal({
  isOpen,
  classes,
  existingStudents,
  feeRules,
  currencySymbol,
  defaultSession,
  onClose,
  onBulkAdmit,
}: BulkAdmissionModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const defaultClass = classes[0];

  const [fileName, setFileName] = useState<string>('');
  const [parseError, setParseError] = useState<string>('');
  const [rawHeaders, setRawHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<unknown[][]>([]);
  const [columnMapping, setColumnMapping] = useState<Partial<Record<TargetFieldKey, number>>>({});
  const [excludedRows, setExcludedRows] = useState<Set<number>>(new Set());

  // Default batch settings for omitted/blank columns
  const [defaultClassId, setDefaultClassId] = useState<string>(defaultClass?.id ?? '');
  const [defaultSection, setDefaultSection] = useState<string>(defaultClass?.sections[0] ?? 'A');
  const [batchSession, setBatchSession] = useState<string>(defaultSession);
  const [batchAdmissionDate, setBatchAdmissionDate] = useState<string>(getTodayIso);
  const [autoAssignRollIfBlank, setAutoAssignRollIfBlank] = useState<boolean>(true);

  // Fee generation settings
  const [includeAdmissionFee, setIncludeAdmissionFee] = useState<boolean>(true);
  const [includeFirstMonthTuition, setIncludeFirstMonthTuition] = useState<boolean>(true);
  const [includeLabFee, setIncludeLabFee] = useState<boolean>(true);
  const [paymentMode, setPaymentMode] = useState<PaymentModeOption>('due');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [dueDate, setDueDate] = useState<string>(getDefaultDueIso);

  const selectedDefaultClass = useMemo(
    () => classes.find((c) => c.id === defaultClassId) ?? classes[0],
    [classes, defaultClassId]
  );

  const resetUploadState = () => {
    setFileName('');
    setParseError('');
    setRawHeaders([]);
    setRawRows([]);
    setColumnMapping({});
    setExcludedRows(new Set());
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const resolveClassFromText = (rawClassText: string): CollegeClass | undefined => {
    const clean = rawClassText.trim().toLowerCase();
    if (!clean) return selectedDefaultClass;

    // 1. Exact ID / Code / Name match
    const exact = classes.find(
      (c) =>
        c.id.toLowerCase() === clean ||
        c.code.toLowerCase() === clean ||
        c.name.toLowerCase() === clean
    );
    if (exact) return exact;

    // 2. Partial match
    const partial = classes.find(
      (c) =>
        c.name.toLowerCase().includes(clean) ||
        clean.includes(c.name.toLowerCase()) ||
        c.code.toLowerCase().includes(clean)
    );
    return partial;
  };

  const autoDetectMapping = (headers: string[]) => {
    const normalized = headers.map((h) => normalizeHeaderKey(h));
    const map: Partial<Record<TargetFieldKey, number>> = {};
    const usedIndices = new Set<number>();

    for (const spec of FIELD_SPECS) {
      const exactIdx = normalized.findIndex(
        (h, idx) => !usedIndices.has(idx) && spec.aliases.includes(h)
      );
      if (exactIdx !== -1) {
        map[spec.key] = exactIdx;
        usedIndices.add(exactIdx);
        continue;
      }
      const fuzzyIdx = normalized.findIndex(
        (h, idx) =>
          !usedIndices.has(idx) &&
          h.length > 0 &&
          spec.aliases.some((alias) => h.includes(alias) || alias.includes(h))
      );
      if (fuzzyIdx !== -1) {
        map[spec.key] = fuzzyIdx;
        usedIndices.add(fuzzyIdx);
      }
    }
    return map;
  };

  const handleFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setParseError('');

    const lowerName = file.name.toLowerCase();
    if (
      !lowerName.endsWith('.csv') &&
      !lowerName.endsWith('.xlsx') &&
      !lowerName.endsWith('.xls')
    ) {
      setParseError('Please upload a valid .csv, .xlsx, or .xls spreadsheet file.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const workbook = lowerName.endsWith('.csv')
        ? XLSX.read(new TextDecoder('utf-8').decode(buffer), { type: 'string' })
        : XLSX.read(buffer, { type: 'array', cellDates: true });

      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        setParseError('No worksheet found in the uploaded file.');
        return;
      }

      const sheet = workbook.Sheets[firstSheetName];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        blankrows: false,
      });

      if (!matrix || matrix.length < 2) {
        setParseError(
          'The spreadsheet must include a header row and at least one student row.'
        );
        return;
      }

      const headerRow = (matrix[0] || []).map((cell, idx) => {
        const text = stringifyCell(cell);
        return text || `Column ${idx + 1}`;
      });
      const dataRows = matrix
        .slice(1)
        .filter((row) => Array.isArray(row) && row.some((cell) => stringifyCell(cell) !== ''));

      if (dataRows.length === 0) {
        setParseError('No student data rows found below the header row.');
        return;
      }

      setFileName(file.name);
      setRawHeaders(headerRow);
      setRawRows(dataRows);
      setColumnMapping(autoDetectMapping(headerRow));
      setExcludedRows(new Set());
    } catch {
      setParseError(
        'Could not parse this file. Please ensure it is a valid CSV or Excel (.xlsx/.xls) workbook.'
      );
    }
  };

  const handleDownloadTemplate = (format: 'xlsx' | 'csv') => {
    const cls1 = classes[0];
    const cls2 = classes[1] ?? classes[0];
    const cls1NextRoll =
      existingStudents.filter((s) => s.classId === cls1?.id).reduce((m, s) => Math.max(m, s.rollNo), 100) +
      1;
    const cls2NextRoll =
      existingStudents.filter((s) => s.classId === cls2?.id).reduce((m, s) => Math.max(m, s.rollNo), 200) +
      1;

    const templateHeaders = [
      'Student Name',
      'Class',
      'Section',
      'Roll No',
      'Gender',
      'Phone',
      'Guardian Phone',
      'Father Name',
      'Mother Name',
      'Date of Birth',
      'Blood Group',
      'Address',
      'Email',
      'Session',
      'Admission Date',
      'Discount',
      'Paid Amount',
      'Notes',
    ];

    const sampleRows = [
      [
        'Ayman Rahman',
        cls1?.code || cls1?.name || 'Class 1',
        cls1?.sections[0] || 'A',
        cls1NextRoll,
        'Male',
        '01711000111',
        '01711000112',
        'Mizanur Rahman',
        'Nasrin Akter',
        '2010-04-12',
        'O+',
        'Dhanmondi, Dhaka',
        'ayman@example.com',
        batchSession || defaultSession,
        batchAdmissionDate || getTodayIso(),
        0,
        0,
        'Bulk upload sample',
      ],
      [
        'Nusrat Jahan',
        cls2?.code || cls2?.name || 'Class 1',
        cls2?.sections[0] || 'A',
        cls2NextRoll + (cls1?.id === cls2?.id ? 1 : 0),
        'Female',
        '01811000222',
        '01811000223',
        'Kamrul Hasan',
        'Salma Begum',
        '2010-08-21',
        'B+',
        'Uttara, Dhaka',
        'nusrat@example.com',
        batchSession || defaultSession,
        batchAdmissionDate || getTodayIso(),
        500,
        0,
        '',
      ],
    ];

    const worksheet = XLSX.utils.aoa_to_sheet([templateHeaders, ...sampleRows]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Bulk Admission');

    if (format === 'xlsx') {
      XLSX.writeFile(workbook, 'Bulk_Admission_Template.xlsx');
    } else {
      XLSX.writeFile(workbook, 'Bulk_Admission_Template.csv', { bookType: 'csv' });
    }
  };

  // Parse & validate rows with sequential roll tracking per class
  const parsedRows = useMemo(() => {
    if (rawRows.length === 0) return [];

    // Seed next roll counter per class from existing students
    const classRollCursor = new Map<string, number>();
    for (let i = 0; i < classes.length; i++) {
      const cls = classes[i];
      const clsStudents = existingStudents.filter((s) => s.classId === cls.id);
      const maxExisting =
        clsStudents.length > 0
          ? Math.max(...clsStudents.map((s) => s.rollNo))
          : (i + 1) * 100;
      classRollCursor.set(cls.id, maxExisting);
    }

    const getCell = (row: unknown[], key: TargetFieldKey): unknown => {
      const idx = columnMapping[key];
      if (idx === undefined || idx < 0) return '';
      return row[idx];
    };

    return rawRows.map((row, rowIndex) => {
      const errors: string[] = [];

      const name = stringifyCell(getCell(row, 'name'));
      if (!name) {
        errors.push('Student Name is required');
      }

      const rawClassText = stringifyCell(getCell(row, 'className'));
      const resolvedClass = rawClassText
        ? resolveClassFromText(rawClassText)
        : selectedDefaultClass;

      if (!resolvedClass) {
        errors.push(`Unknown class "${rawClassText}"`);
      }

      const rawSection = stringifyCell(getCell(row, 'section')).toUpperCase();
      let resolvedSection = defaultSection || 'A';
      if (resolvedClass) {
        if (rawSection) {
          const matchedSec = resolvedClass.sections.find(
            (s) => s.toUpperCase() === rawSection
          );
          resolvedSection = matchedSec ?? rawSection;
        } else {
          resolvedSection = resolvedClass.sections.includes(defaultSection)
            ? defaultSection
            : resolvedClass.sections[0] ?? 'A';
        }
      }

      const rawRollVal = stringifyCell(getCell(row, 'rollNo'));
      let resolvedRoll = Math.round(parseNumeric(rawRollVal));
      if (resolvedRoll <= 0) {
        if (autoAssignRollIfBlank && resolvedClass) {
          const next = (classRollCursor.get(resolvedClass.id) ?? 100) + 1;
          classRollCursor.set(resolvedClass.id, next);
          resolvedRoll = next;
        } else {
          errors.push('Invalid Roll No');
        }
      } else if (resolvedClass) {
        const curMax = classRollCursor.get(resolvedClass.id) ?? 0;
        if (resolvedRoll > curMax) {
          classRollCursor.set(resolvedClass.id, resolvedRoll);
        }
      }

      const session =
        stringifyCell(getCell(row, 'session')) ||
        resolvedClass?.academicYear?.trim() ||
        batchSession ||
        defaultSession;

      const admissionDate = normalizeDateCell(
        getCell(row, 'admissionDate'),
        batchAdmissionDate || getTodayIso()
      );
      const dateOfBirth = normalizeDateCell(getCell(row, 'dateOfBirth'), '2009-05-15');
      const gender = normalizeGender(stringifyCell(getCell(row, 'gender')));
      const bloodGroup = stringifyCell(getCell(row, 'bloodGroup')) || 'O+';
      const phone = normalizePhoneCell(getCell(row, 'phone'));
      const guardianPhone = normalizePhoneCell(getCell(row, 'guardianPhone')) || phone;
      const fatherName = stringifyCell(getCell(row, 'fatherName'));
      const motherName = stringifyCell(getCell(row, 'motherName'));
      const email = stringifyCell(getCell(row, 'email'));
      const address = stringifyCell(getCell(row, 'address'));
      const customStudentCode = stringifyCell(getCell(row, 'studentCode'));
      const notes = stringifyCell(getCell(row, 'notes'));
      const discount = Math.max(0, Math.round(parseNumeric(getCell(row, 'discount'))));
      const csvPaid = Math.max(0, Math.round(parseNumeric(getCell(row, 'paidAmount'))));

      // Compute expected fee
      let grossFee = 0;
      if (resolvedClass) {
        const matchedRule = resolveFeeRule(
          feeRules,
          resolvedClass.id,
          resolvedSection,
          session
        );
        const admFee = matchedRule ? matchedRule.admissionFee : resolvedClass.admissionFee;
        const tuiFee = matchedRule ? matchedRule.monthlyTuition : resolvedClass.monthlyTuition;
        const labFee = matchedRule ? matchedRule.labFee : resolvedClass.labFee;

        if (includeAdmissionFee) grossFee += admFee;
        if (includeFirstMonthTuition) grossFee += tuiFee;
        if (includeLabFee && labFee > 0) grossFee += labFee;
      }

      const appliedDiscount = Math.min(discount, grossFee);
      const netFee = Math.max(0, grossFee - appliedDiscount);
      const initialPaidAmount =
        paymentMode === 'full'
          ? netFee
          : paymentMode === 'csv_paid'
          ? Math.min(csvPaid, netFee)
          : 0;

      const payload: BulkAdmitStudentItem | null =
        errors.length === 0 && resolvedClass
          ? {
              customStudentCode: customStudentCode || undefined,
              name,
              fatherName,
              motherName,
              phone,
              guardianPhone,
              email,
              address,
              dateOfBirth,
              gender,
              bloodGroup,
              classId: resolvedClass.id,
              section: resolvedSection,
              rollNo: resolvedRoll,
              session,
              admissionDate,
              notes: notes || undefined,
              includeAdmissionFee,
              includeFirstMonthTuition,
              includeLabFee,
              discount: appliedDiscount,
              initialPaidAmount,
              paymentMethod,
              dueDate: dueDate || admissionDate,
            }
          : null;

      return {
        rowIndex,
        name,
        resolvedClass,
        resolvedSection,
        resolvedRoll,
        gender,
        phone,
        netFee,
        initialPaidAmount,
        errors,
        payload,
      };
    });
  }, [
    rawRows,
    classes,
    existingStudents,
    columnMapping,
    selectedDefaultClass,
    defaultSection,
    autoAssignRollIfBlank,
    batchSession,
    defaultSession,
    batchAdmissionDate,
    feeRules,
    includeAdmissionFee,
    includeFirstMonthTuition,
    includeLabFee,
    paymentMode,
    paymentMethod,
    dueDate,
  ]);

  const readyRows = useMemo(
    () =>
      parsedRows.filter(
        (r) => r.errors.length === 0 && r.payload !== null && !excludedRows.has(r.rowIndex)
      ),
    [parsedRows, excludedRows]
  );

  const errorCount = useMemo(
    () => parsedRows.filter((r) => r.errors.length > 0).length,
    [parsedRows]
  );

  const totalBatchNetFee = useMemo(
    () => readyRows.reduce((sum, r) => sum + r.netFee, 0),
    [readyRows]
  );

  const totalBatchPaid = useMemo(
    () => readyRows.reduce((sum, r) => sum + r.initialPaidAmount, 0),
    [readyRows]
  );

  if (!isOpen) return null;

  const toggleRowIncluded = (rowIndex: number) => {
    setExcludedRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowIndex)) next.delete(rowIndex);
      else next.add(rowIndex);
      return next;
    });
  };

  const handleImportSubmit = () => {
    const items = readyRows
      .map((r) => r.payload)
      .filter((item): item is BulkAdmitStudentItem => item !== null);
    if (items.length === 0) return;

    onBulkAdmit(items);
    resetUploadState();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-5 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-gradient-to-r from-indigo-950 via-indigo-900 to-slate-900 px-6 py-4 text-white">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-400/20 text-cyan-300 ring-1 ring-cyan-300/30">
              <FileSpreadsheet className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold tracking-tight text-white">
                Bulk Student Admission (CSV / Excel)
              </h2>
              <p className="truncate text-xs text-indigo-200/85">
                Upload a CSV or Excel sheet (.xlsx, .xls, .csv) to admit multiple students at once
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close bulk admission modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {/* Step 1: Template Download & Upload Dropzone */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 lg:col-span-5 space-y-3">
              <div>
                <p className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                  1. Download Sample Template
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Fill student rows in Excel or CSV. Only <strong>Student Name</strong> is strictly
                  required — missing Class, Section, or Roll auto-fill from Step 2.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('xlsx')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  Excel Template (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('csv')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV Template (.csv)
                </button>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFilePicked(e.dataTransfer.files?.[0]);
                }}
                className="flex h-full flex-col items-center justify-center rounded-xl border-2 border-dashed border-indigo-300 bg-indigo-50/40 p-5 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/70"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  onChange={(e) => void handleFilePicked(e.target.files?.[0])}
                  className="hidden"
                />
                <Upload className="h-7 w-7 text-indigo-600" />
                {fileName ? (
                  <div className="mt-2 space-y-2">
                    <p className="text-sm font-bold text-slate-900">
                      Loaded: <span className="text-indigo-700">{fileName}</span>
                    </p>
                    <p className="font-mono text-xs text-slate-600 tabular-nums">
                      {rawRows.length} rows detected · {readyRows.length} ready to admit
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 whitespace-nowrap"
                      >
                        Choose Another File
                      </button>
                      <button
                        type="button"
                        onClick={resetUploadState}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2 space-y-2">
                    <p className="text-sm font-semibold text-slate-800">
                      Drop your CSV or Excel file here, or click to browse
                    </p>
                    <p className="text-xs text-slate-500">
                      Supports .xlsx, .xls, and UTF-8 .csv spreadsheets (Bangla &amp; English names)
                    </p>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-1 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 whitespace-nowrap"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Select CSV / Excel File
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {parseError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}

          {/* Step 2: Default Batch Settings & Fee Billing Options */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
            <p className="text-xs font-bold text-slate-900 uppercase tracking-wide">
              2. Batch Defaults &amp; Admission Fee Billing
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Fallback Class (if blank in file)
                </label>
                <select
                  value={defaultClassId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setDefaultClassId(nextId);
                    const cls = classes.find((c) => c.id === nextId);
                    if (cls) {
                      setDefaultSection(cls.sections[0] ?? 'A');
                      if (cls.academicYear?.trim()) {
                        setBatchSession(cls.academicYear.trim());
                      }
                    }
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Fallback Section
                </label>
                <select
                  value={defaultSection}
                  onChange={(e) => setDefaultSection(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                >
                  {(selectedDefaultClass?.sections ?? ['A']).map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Default Session
                </label>
                <input
                  type="text"
                  value={batchSession}
                  onChange={(e) => setBatchSession(e.target.value)}
                  placeholder="2026-2027"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Default Admission Date
                </label>
                <input
                  type="date"
                  value={batchAdmissionDate}
                  onChange={(e) => setBatchAdmissionDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs font-medium text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-slate-700">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={autoAssignRollIfBlank}
                    onChange={(e) => setAutoAssignRollIfBlank(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  Auto-assign sequential Roll if blank
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={includeAdmissionFee}
                    onChange={(e) => setIncludeAdmissionFee(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  Admission Fee
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={includeFirstMonthTuition}
                    onChange={(e) => setIncludeFirstMonthTuition(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  1st Month Tuition
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={includeLabFee}
                    onChange={(e) => setIncludeLabFee(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                  />
                  Lab Fee
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentModeOption)}
                  aria-label="Fee Payment Status"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <option value="due">Create Due Invoice (Unpaid)</option>
                  <option value="full">Mark Full Admission Fee Paid</option>
                  <option value="csv_paid">Use &quot;Paid Amount&quot; Column from File</option>
                </select>
                {paymentMode !== 'due' && (
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    aria-label="Payment Method"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                  >
                    <option value="Cash">Cash</option>
                    <option value="bKash">bKash</option>
                    <option value="Nagad">Nagad</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Card">Card</option>
                  </select>
                )}
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  title="Invoice Due Date"
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-800"
                />
              </div>
            </div>
          </div>

          {/* Step 3: Column Mapping + Preview Table (Shown once file is loaded) */}
          {rawHeaders.length > 0 && (
            <>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 uppercase tracking-wide">
                    3. Column Mapping ({rawHeaders.length} file columns detected)
                  </p>
                  <span className="text-[11px] text-slate-500">
                    Auto-matched by header name — adjust if needed
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                  {FIELD_SPECS.slice(0, 10).map((spec) => (
                    <div key={spec.key}>
                      <label className="mb-1 block truncate text-[11px] font-semibold text-slate-700">
                        {spec.label}
                        {spec.required ? ' *' : ''}
                      </label>
                      <select
                        value={columnMapping[spec.key] ?? ''}
                        onChange={(e) => {
                          const val = e.target.value;
                          setColumnMapping((prev) => {
                            const next = { ...prev };
                            if (val === '') delete next[spec.key];
                            else next[spec.key] = Number(val);
                            return next;
                          });
                        }}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                      >
                        <option value="">— Not Mapped —</option>
                        {rawHeaders.map((h, idx) => (
                          <option key={`${h}-${idx}`} value={idx}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Validation Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
                <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" />
                    {readyRows.length} Ready to Admit
                  </span>
                  {errorCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-rose-600">
                      <AlertCircle className="h-4 w-4" />
                      {errorCount} Row(s) Skipped (Error)
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-4 font-mono text-slate-700 tabular-nums">
                  <span>
                    Total Billed:{' '}
                    <strong className="text-slate-900">
                      {formatMoney(totalBatchNetFee, currencySymbol)}
                    </strong>
                  </span>
                  <span>
                    Initial Paid:{' '}
                    <strong className="text-emerald-700">
                      {formatMoney(totalBatchPaid, currencySymbol)}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Preview Table */}
              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="max-h-64 overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="w-10 px-3 py-2.5 text-center">Import</th>
                        <th className="px-3 py-2.5">Row</th>
                        <th className="px-3 py-2.5">Student Name</th>
                        <th className="px-3 py-2.5">Class &amp; Sec</th>
                        <th className="px-3 py-2.5 text-right">Roll</th>
                        <th className="px-3 py-2.5">Phone</th>
                        <th className="px-3 py-2.5 text-right">Net Fee</th>
                        <th className="px-3 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {parsedRows.map((row) => {
                        const hasErr = row.errors.length > 0;
                        const checked = !hasErr && !excludedRows.has(row.rowIndex);
                        return (
                          <tr
                            key={row.rowIndex}
                            className={
                              hasErr
                                ? 'bg-rose-50/60'
                                : checked
                                ? 'hover:bg-slate-50'
                                : 'bg-slate-50/80 opacity-60'
                            }
                          >
                            <td className="px-3 py-2 text-center">
                              <input
                                type="checkbox"
                                disabled={hasErr}
                                checked={checked}
                                onChange={() => toggleRowIncluded(row.rowIndex)}
                                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 disabled:opacity-40"
                                aria-label={`Include row ${row.rowIndex + 1}`}
                              />
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-500 tabular-nums">
                              #{row.rowIndex + 1}
                            </td>
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              {row.name || '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-700">
                              {row.resolvedClass?.name ?? 'Unknown'}{' '}
                              <span className="text-slate-400">· Sec {row.resolvedSection}</span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {row.resolvedRoll > 0 ? row.resolvedRoll : '—'}
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600">
                              {row.phone || '—'}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                              {formatMoney(row.netFee, currencySymbol)}
                            </td>
                            <td className="px-3 py-2">
                              {hasErr ? (
                                <span className="font-medium text-rose-600">
                                  {row.errors.join(', ')}
                                </span>
                              ) : checked ? (
                                <span className="font-semibold text-emerald-700">Ready</span>
                              ) : (
                                <span className="text-slate-500">Skipped</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <p className="text-xs text-slate-500">
            All admitted students receive unique Student IDs and sync automatically across devices.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={readyRows.length === 0}
              onClick={handleImportSubmit}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Users className="h-4 w-4" />
              Admit {readyRows.length} Student{readyRows.length === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
