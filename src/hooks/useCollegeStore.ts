import { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_COLLEGE_STATE } from '../data/seedData';
import {
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  CollegeState,
  FeeCategory,
  FeeInvoice,
  FeeTransaction,
  PaymentMethod,
  Student,
} from '../types/college';
import {
  formatCurrentTime,
  generateId,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
} from '../utils/formatters';

const STORAGE_KEY = 'campusledger_data_v1';

function loadInitialState(): CollegeState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_COLLEGE_STATE;
    const parsed = JSON.parse(raw) as CollegeState;
    if (
      parsed &&
      Array.isArray(parsed.classes) &&
      Array.isArray(parsed.students) &&
      Array.isArray(parsed.invoices) &&
      Array.isArray(parsed.transactions) &&
      Array.isArray(parsed.attendance) &&
      parsed.settings
    ) {
      return {
        ...parsed,
        settings: {
          ...INITIAL_COLLEGE_STATE.settings,
          ...parsed.settings,
        },
      };
    }
    return INITIAL_COLLEGE_STATE;
  } catch {
    return INITIAL_COLLEGE_STATE;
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

export function useCollegeStore() {
  const [state, setState] = useState<CollegeState>(loadInitialState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors silently
    }
  }, [state]);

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

  const getStudentFinancials = useCallback(
    (studentId: string) => {
      const studentInvoices = state.invoices.filter((inv) => inv.studentId === studentId);
      let totalBilled = 0;
      let totalDiscount = 0;
      let totalPaid = 0;
      let totalDue = 0;
      let overdueCount = 0;
      let pendingInvoiceCount = 0;
      const todayStr = '2026-11-28';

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

      return {
        invoices: studentInvoices,
        totalBilled,
        totalDiscount,
        netBilled: Math.max(0, totalBilled - totalDiscount),
        totalPaid,
        totalDue,
        pendingInvoiceCount,
        overdueCount,
      };
    },
    [state.invoices]
  );

  const getStudentAttendanceStats = useCallback(
    (studentId: string) => {
      let present = 0;
      let absent = 0;
      let late = 0;
      for (const rec of state.attendance) {
        const status = rec.entries[studentId];
        if (status === 'present') present += 1;
        else if (status === 'absent') absent += 1;
        else if (status === 'late') late += 1;
      }
      const totalDays = present + absent + late;
      const rate = totalDays > 0 ? Math.round(((present + late * 0.5) / totalDays) * 100) : 100;
      return { present, absent, late, totalDays, rate };
    },
    [state.attendance]
  );

  const admitStudent = useCallback(
    (
      payload: AdmitStudentPayload
    ): { student: Student; invoice: FeeInvoice | null; receipt: FeeTransaction | null } => {
      const studentId = generateId('stu');
      const yearPrefix = payload.admissionDate.slice(0, 4) || '2026';
      const studentCode = `CL-${yearPrefix}-${payload.rollNo}`;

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
        rollNo: payload.rollNo,
        session: payload.session,
        admissionDate: payload.admissionDate,
        status: 'active',
        photoUrl: payload.photoUrl,
        notes: payload.notes?.trim(),
      };

      const cls = state.classes.find((c) => c.id === payload.classId);
      const feeParts: string[] = [];
      let totalFee = 0;

      if (cls) {
        if (payload.includeAdmissionFee) {
          totalFee += cls.admissionFee;
          feeParts.push('Admission');
        }
        if (payload.includeFirstMonthTuition) {
          totalFee += cls.monthlyTuition;
          feeParts.push('1st Month Tuition');
        }
        if (payload.includeLabFee && cls.labFee > 0) {
          totalFee += cls.labFee;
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
          const nextNum = 851 + state.transactions.length;
          createdReceipt = {
            id: generateId('txn'),
            receiptNo: `RCP-2026-${String(nextNum).padStart(4, '0')}`,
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

      setState((prev) => ({
        ...prev,
        students: [newStudent, ...prev.students],
        invoices: createdInvoice ? [createdInvoice, ...prev.invoices] : prev.invoices,
        transactions: createdReceipt ? [createdReceipt, ...prev.transactions] : prev.transactions,
      }));

      return { student: newStudent, invoice: createdInvoice, receipt: createdReceipt };
    },
    [state.classes, state.transactions.length]
  );

  const updateStudent = useCallback((studentId: string, patch: Partial<Student>) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) => (s.id === studentId ? { ...s, ...patch } : s)),
    }));
  }, []);

  const deleteStudent = useCallback((studentId: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== studentId),
      invoices: prev.invoices.filter((inv) => inv.studentId !== studentId),
      transactions: prev.transactions.filter((txn) => txn.studentId !== studentId),
    }));
  }, []);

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

      const nextNum = 851 + state.transactions.length;
      const prevPaid = targetInv.paidAmount;
      const netAmount = getInvoiceNetAmount(targetInv);
      const newReceipt: FeeTransaction = {
        id: generateId('txn'),
        receiptNo: `RCP-2026-${String(nextNum).padStart(4, '0')}`,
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
    [state.invoices, state.transactions.length]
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
        const nextNum = 851 + state.transactions.length;
        receipt = {
          id: generateId('txn'),
          receiptNo: `RCP-2026-${String(nextNum).padStart(4, '0')}`,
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
    [state.transactions.length]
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

        const amount = cls.monthlyTuition + (includeLab ? cls.labFee : 0);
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
          createdAt: '2026-11-28',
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
    [state.classes, state.invoices, state.students]
  );

  const saveClass = useCallback((cls: CollegeClass) => {
    setState((prev) => {
      const exists = prev.classes.some((c) => c.id === cls.id);
      if (exists) {
        return {
          ...prev,
          classes: prev.classes.map((c) => (c.id === cls.id ? cls : c)),
        };
      }
      return {
        ...prev,
        classes: [...prev.classes, cls],
      };
    });
  }, []);

  const deleteClass = useCallback((classId: string) => {
    setState((prev) => ({
      ...prev,
      classes: prev.classes.filter((c) => c.id !== classId),
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<CollegeSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const resetDemoData = useCallback(() => {
    setState(INITIAL_COLLEGE_STATE);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_COLLEGE_STATE));
  }, []);

  return {
    state,
    classMap,
    studentMap,
    getStudentFinancials,
    getStudentAttendanceStats,
    admitStudent,
    updateStudent,
    deleteStudent,
    markAttendance,
    markBulkAttendance,
    collectPayment,
    createFeeInvoiceAndOptionalPay,
    generateMonthlyTuitionForClass,
    saveClass,
    deleteClass,
    updateSettings,
    resetDemoData,
  };
}
