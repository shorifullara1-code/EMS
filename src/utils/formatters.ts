import {
  CollegeSettings,
  DepartmentColor,
  FeeInvoice,
  FeeRule,
  LateFineType,
  Student,
} from '../types/college';

export const CLASS_COLOR_STYLES: Record<
  DepartmentColor,
  {
    bgSoft: string;
    bgSolid: string;
    text: string;
    border: string;
    bar: string;
    ring: string;
    hex: string;
  }
> = {
  blue: {
    bgSoft: 'bg-blue-50',
    bgSolid: 'bg-blue-600',
    text: 'text-blue-700',
    border: 'border-blue-200',
    bar: 'bg-blue-500',
    ring: 'focus:ring-blue-500',
    hex: '#2563EB',
  },
  emerald: {
    bgSoft: 'bg-emerald-50',
    bgSolid: 'bg-emerald-600',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    bar: 'bg-emerald-500',
    ring: 'focus:ring-emerald-500',
    hex: '#059669',
  },
  amber: {
    bgSoft: 'bg-amber-50',
    bgSolid: 'bg-amber-600',
    text: 'text-amber-700',
    border: 'border-amber-200',
    bar: 'bg-amber-500',
    ring: 'focus:ring-amber-500',
    hex: '#D97706',
  },
  violet: {
    bgSoft: 'bg-violet-50',
    bgSolid: 'bg-violet-600',
    text: 'text-violet-700',
    border: 'border-violet-200',
    bar: 'bg-violet-500',
    ring: 'focus:ring-violet-500',
    hex: '#7C3AED',
  },
  teal: {
    bgSoft: 'bg-teal-50',
    bgSolid: 'bg-teal-600',
    text: 'text-teal-700',
    border: 'border-teal-200',
    bar: 'bg-teal-500',
    ring: 'focus:ring-teal-500',
    hex: '#0D9488',
  },
  rose: {
    bgSoft: 'bg-rose-50',
    bgSolid: 'bg-rose-600',
    text: 'text-rose-700',
    border: 'border-rose-200',
    bar: 'bg-rose-500',
    ring: 'focus:ring-rose-500',
    hex: '#E11D48',
  },
};

export function formatMoney(amount: number, symbol = '৳'): string {
  const safeAmount = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${symbol}${safeAmount.toLocaleString('en-US')}`;
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '—';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function getInvoiceNetAmount(inv: FeeInvoice): number {
  return Math.max(0, inv.totalAmount - inv.discount);
}

export function getInvoiceDueAmount(inv: FeeInvoice): number {
  return Math.max(0, getInvoiceNetAmount(inv) - inv.paidAmount);
}

export function isInvoiceOverdue(inv: FeeInvoice, referenceDate = '2026-11-28'): boolean {
  const due = getInvoiceDueAmount(inv);
  if (due <= 0) return false;
  return inv.dueDate < referenceDate;
}

export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatCurrentTime(): string {
  return new Date().toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function resizeImageFile(
  file: File,
  maxDimension = 240,
  preserveTransparency = false
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = preserveTransparency ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mime, preserveTransparency ? 0.9 : 0.8);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export interface ResolvedLateFinePolicy {
  enabled: boolean;
  type: LateFineType;
  amount: number;
  maxCap: number;
  graceDays: number;
  sourceLabel: string;
}

export function resolveFeeRule(
  feeRules: FeeRule[],
  classId: string,
  section: string,
  academicYear: string
): FeeRule | undefined {
  const scoreRule = (r: FeeRule): number => {
    const classMatch = r.classId === classId ? 4 : r.classId === 'all' ? 1 : 0;
    const sectionMatch = r.section === section ? 2 : r.section === 'all' ? 1 : 0;
    const yearMatch = r.academicYear === academicYear ? 2 : r.academicYear === 'all' ? 1 : 0;
    if (classMatch === 0 || sectionMatch === 0 || yearMatch === 0) return 0;
    return classMatch * 100 + sectionMatch * 10 + yearMatch;
  };

  let bestRule: FeeRule | undefined;
  let bestScore = 0;

  for (const r of feeRules) {
    const score = scoreRule(r);
    if (score > bestScore) {
      bestScore = score;
      bestRule = r;
    }
  }

  return bestRule;
}

export function resolveLateFinePolicy(
  feeRules: FeeRule[],
  settings: CollegeSettings,
  classId: string,
  section: string,
  academicYear: string
): ResolvedLateFinePolicy {
  const matched = resolveFeeRule(feeRules, classId, section, academicYear);
  if (matched) {
    return {
      enabled: matched.lateFineEnabled,
      type: matched.lateFineType,
      amount: matched.lateFineAmount,
      maxCap: matched.lateFineMaxCap,
      graceDays: matched.graceDays,
      sourceLabel: `${matched.classId === 'all' ? 'All Classes' : 'Class Rule'} · ${
        matched.section === 'all' ? 'All Sec' : `Sec ${matched.section}`
      } · ${matched.academicYear === 'all' ? 'All Years' : matched.academicYear}`,
    };
  }

  return {
    enabled: settings.lateFineEnabled ?? true,
    type: settings.lateFineType ?? 'fixed',
    amount: settings.lateFineAmount ?? 100,
    maxCap: settings.lateFineMaxCap ?? 500,
    graceDays: settings.graceDays ?? 3,
    sourceLabel: 'Global Default Policy',
  };
}

export function calculateLateFineForInvoice(
  invoice: FeeInvoice,
  student: Student | undefined,
  feeRules: FeeRule[],
  settings: CollegeSettings,
  paymentDate: string
): {
  daysOverdue: number;
  billableDays: number;
  suggestedFine: number;
  policy: ResolvedLateFinePolicy;
} {
  const policy = resolveLateFinePolicy(
    feeRules,
    settings,
    student?.classId ?? invoice.classId,
    student?.section ?? 'all',
    student?.session ?? settings.academicSession
  );

  const due = getInvoiceDueAmount(invoice);
  if (due <= 0 || !invoice.dueDate || !paymentDate) {
    return { daysOverdue: 0, billableDays: 0, suggestedFine: 0, policy };
  }

  const dueMs = new Date(`${invoice.dueDate}T00:00:00`).getTime();
  const payMs = new Date(`${paymentDate}T00:00:00`).getTime();
  if (Number.isNaN(dueMs) || Number.isNaN(payMs) || payMs <= dueMs) {
    return { daysOverdue: 0, billableDays: 0, suggestedFine: 0, policy };
  }

  const daysOverdue = Math.floor((payMs - dueMs) / (1000 * 60 * 60 * 24));
  const billableDays = Math.max(0, daysOverdue - (policy.graceDays || 0));

  if (!policy.enabled || billableDays <= 0 || policy.amount <= 0) {
    return { daysOverdue, billableDays, suggestedFine: 0, policy };
  }

  let suggestedFine = 0;
  if (policy.type === 'fixed') {
    suggestedFine = Math.round(policy.amount);
  } else {
    suggestedFine = Math.round(billableDays * policy.amount);
    if (policy.maxCap > 0) {
      suggestedFine = Math.min(suggestedFine, Math.round(policy.maxCap));
    }
  }

  return { daysOverdue, billableDays, suggestedFine, policy };
}
