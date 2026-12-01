import { useCallback, useEffect, useMemo, useState } from 'react';
import { INITIAL_COLLEGE_STATE } from '../data/seedData';
import {
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  CollegeState,
  CustomFeeHead,
  FeeCategory,
  FeeInvoice,
  FeeRule,
  FeeTransaction,
  FeeTransactionLineItem,
  PaymentMethod,
  Student,
} from '../types/college';
import {
  formatCurrentTime,
  generateId,
  getInvoiceDueAmount,
  getInvoiceNetAmount,
  resolveFeeRule,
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
        feeRules: Array.isArray(parsed.feeRules)
          ? parsed.feeRules
          : INITIAL_COLLEGE_STATE.feeRules,
        customFeeHeads: Array.isArray(parsed.customFeeHeads)
          ? parsed.customFeeHeads
          : INITIAL_COLLEGE_STATE.customFeeHeads,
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
      const matchedRule = resolveFeeRule(
        state.feeRules,
        payload.classId,
        payload.section,
        payload.session
      );
      const feeParts: string[] = [];
      let totalFee = 0;

      if (cls) {
        const admFee = matchedRule ? matchedRule.admissionFee : cls.admissionFee;
        const tuiFee = matchedRule ? matchedRule.monthlyTuition : cls.monthlyTuition;
        const labFee = matchedRule ? matchedRule.labFee : cls.labFee;

        if (payload.includeAdmissionFee) {
          totalFee += admFee;
          feeParts.push('Admission');
        }
        if (payload.includeFirstMonthTuition) {
          totalFee += tuiFee;
          feeParts.push('1st Month Tuition');
        }
        if (payload.includeLabFee && labFee > 0) {
          totalFee += labFee;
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
    [state.classes, state.feeRules, state.transactions.length]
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

        const rule = resolveFeeRule(state.feeRules, classId, stu.section, stu.session);
        const monthlyAmt = rule ? rule.monthlyTuition : cls.monthlyTuition;
        const labAmt = rule ? rule.labFee : cls.labFee;
        const amount = monthlyAmt + (includeLab ? labAmt : 0);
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
          createdAt: '2026-12-01',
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
    [state.classes, state.feeRules, state.invoices, state.students]
  );

  const collectMultiplePayments = useCallback(
    (params: {
      studentId: string;
      items: {
        invoiceId: string;
        waiverAmount: number;
        lateFineAmount: number;
        amountPaid: number;
      }[];
      paymentMethod: PaymentMethod;
      paidAt: string;
      remarks?: string;
    }): FeeTransaction | null => {
      if (params.items.length === 0) return null;

      const updatesMap = new Map<
        string,
        {
          nextTotalAmount: number;
          nextDiscount: number;
          nextPaidAmount: number;
          nextStatus: FeeInvoice['status'];
          nextLateFineApplied: number;
        }
      >();
      const lineItems: FeeTransactionLineItem[] = [];
      let totalPaidSum = 0;

      for (const item of params.items) {
        const inv = state.invoices.find((i) => i.id === item.invoiceId);
        if (!inv || inv.studentId !== params.studentId) continue;

        const currentDue = getInvoiceDueAmount(inv);
        if (currentDue <= 0) continue;

        const lateFine = Math.max(0, Math.round(item.lateFineAmount || 0));
        const maxWaivable = currentDue + lateFine;
        const waiver = Math.max(0, Math.min(Math.round(item.waiverAmount || 0), maxWaivable));
        const nextTotalAmount = inv.totalAmount + lateFine;
        const nextDiscount = inv.discount + waiver;
        const nextNet = Math.max(0, nextTotalAmount - nextDiscount);
        const maxPayable = Math.max(0, nextNet - inv.paidAmount);
        const validPaid = Math.max(0, Math.min(Math.round(item.amountPaid || 0), maxPayable));

        if (validPaid <= 0 && waiver <= 0 && lateFine <= 0) continue;

        const nextPaidAmount = inv.paidAmount + validPaid;
        const balanceAfter = Math.max(0, nextNet - nextPaidAmount);
        const nextStatus: FeeInvoice['status'] =
          balanceAfter === 0 ? 'paid' : nextPaidAmount > 0 ? 'partial' : 'due';

        updatesMap.set(inv.id, {
          nextTotalAmount,
          nextDiscount,
          nextPaidAmount,
          nextStatus,
          nextLateFineApplied: (inv.lateFineApplied ?? 0) + lateFine,
        });

        totalPaidSum += validPaid;

        lineItems.push({
          invoiceId: inv.id,
          title: inv.title,
          category: inv.category,
          billingMonth: inv.billingMonth,
          grossAmount: inv.totalAmount,
          discountBefore: inv.discount,
          waiverAppliedNow: waiver,
          lateFineAdded: lateFine,
          previouslyPaid: inv.paidAmount,
          paidNow: validPaid,
          balanceAfter,
        });
      }

      if (lineItems.length === 0) return null;

      const nextNum = 851 + state.transactions.length;
      const firstItem = lineItems[0];
      const summaryTitle =
        lineItems.length === 1
          ? firstItem.title
          : `${firstItem.title} + ${lineItems.length - 1} more`;

      const newReceipt: FeeTransaction = {
        id: generateId('txn'),
        receiptNo: `RCP-2026-${String(nextNum).padStart(4, '0')}`,
        studentId: params.studentId,
        invoiceId: firstItem.invoiceId,
        invoiceTitle: summaryTitle,
        amountPaid: totalPaidSum,
        paymentMethod: params.paymentMethod,
        paidAt: params.paidAt,
        paidTime: formatCurrentTime(),
        collectedBy: 'Accounts Desk',
        remarks: params.remarks?.trim() || undefined,
        feeSnapshot:
          lineItems.length === 1
            ? {
                category: firstItem.category,
                billingMonth: firstItem.billingMonth,
                grossAmount: firstItem.grossAmount + firstItem.lateFineAdded,
                discount: firstItem.discountBefore + firstItem.waiverAppliedNow,
                previouslyPaid: firstItem.previouslyPaid,
                balanceAfter: firstItem.balanceAfter,
              }
            : undefined,
        lineItems,
      };

      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) => {
          const patch = updatesMap.get(inv.id);
          if (!patch) return inv;
          return {
            ...inv,
            totalAmount: patch.nextTotalAmount,
            discount: patch.nextDiscount,
            paidAmount: patch.nextPaidAmount,
            status: patch.nextStatus,
            lateFineApplied: patch.nextLateFineApplied,
          };
        }),
        transactions: [newReceipt, ...prev.transactions],
      }));

      return newReceipt;
    },
    [state.invoices, state.transactions.length]
  );

  const saveFeeRule = useCallback((rule: FeeRule) => {
    setState((prev) => {
      const exists = prev.feeRules.some((r) => r.id === rule.id);
      if (exists) {
        return {
          ...prev,
          feeRules: prev.feeRules.map((r) => (r.id === rule.id ? rule : r)),
        };
      }
      return {
        ...prev,
        feeRules: [rule, ...prev.feeRules],
      };
    });
  }, []);

  const deleteFeeRule = useCallback((ruleId: string) => {
    setState((prev) => ({
      ...prev,
      feeRules: prev.feeRules.filter((r) => r.id !== ruleId),
    }));
  }, []);

  const applyFeeRuleBilling = useCallback(
    (params: {
      classId: string;
      section: string;
      academicYear: string;
      category: FeeCategory;
      title: string;
      amount: number;
      billingMonth: string;
      dueDate: string;
    }): number => {
      if (params.amount <= 0) return 0;

      const matchingStudents = state.students.filter((stu) => {
        if (stu.status !== 'active') return false;
        if (params.classId !== 'all' && stu.classId !== params.classId) return false;
        if (params.section !== 'all' && stu.section !== params.section) return false;
        if (params.academicYear !== 'all' && stu.session !== params.academicYear) return false;
        return true;
      });

      const newInvoices: FeeInvoice[] = [];
      for (const stu of matchingStudents) {
        const duplicate = state.invoices.some(
          (inv) =>
            inv.studentId === stu.id &&
            inv.category === params.category &&
            inv.billingMonth === params.billingMonth &&
            inv.title.toLowerCase() === params.title.trim().toLowerCase()
        );
        if (duplicate) continue;

        newInvoices.push({
          id: generateId('inv'),
          studentId: stu.id,
          classId: stu.classId,
          title: params.title.trim(),
          category: params.category,
          billingMonth: params.billingMonth,
          totalAmount: Math.round(params.amount),
          discount: 0,
          paidAmount: 0,
          dueDate: params.dueDate,
          createdAt: '2026-12-01',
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
    [state.invoices, state.students]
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

  const deleteClass = useCallback((classId: string, reassignToClassId?: string) => {
    setState((prev) => {
      const targetClass = reassignToClassId
        ? prev.classes.find((c) => c.id === reassignToClassId)
        : undefined;

      const updatedStudents = targetClass
        ? prev.students.map((s) =>
            s.classId === classId
              ? {
                  ...s,
                  classId: targetClass.id,
                  section: targetClass.sections.includes(s.section)
                    ? s.section
                    : targetClass.sections[0] ?? 'A',
                }
              : s
          )
        : prev.students.filter((s) => s.classId !== classId);

      const remainingStudentIds = new Set(updatedStudents.map((s) => s.id));

      return {
        ...prev,
        classes: prev.classes.filter((c) => c.id !== classId),
        feeRules: prev.feeRules.filter((r) => r.classId !== classId),
        students: updatedStudents,
        invoices: prev.invoices.filter((inv) => remainingStudentIds.has(inv.studentId)),
      };
    });
  }, []);

  const promoteStudents = useCallback(
    (params: {
      studentIds: string[];
      targetClassId: string | 'GRADUATE';
      targetSection: string; // specific section or 'keep'
      targetSession: string;
      rollMode: 'keep' | 'sequential';
      startingRollNo?: number;
    }): number => {
      const idSet = new Set(params.studentIds);
      if (idSet.size === 0) return 0;

      let promotedCount = 0;

      setState((prev) => {
        if (params.targetClassId === 'GRADUATE') {
          const updated = prev.students.map((stu) => {
            if (!idSet.has(stu.id)) return stu;
            promotedCount += 1;
            return {
              ...stu,
              status: 'graduated' as const,
              session: params.targetSession.trim() || stu.session,
            };
          });
          return { ...prev, students: updated };
        }

        const targetClass = prev.classes.find((c) => c.id === params.targetClassId);
        if (!targetClass) return prev;

        // Sort selected students by current rollNo so sequential assignment is orderly
        const orderedSelectedIds = prev.students
          .filter((s) => idSet.has(s.id))
          .sort((a, b) => a.rollNo - b.rollNo)
          .map((s) => s.id);

        const nextRollMap = new Map<string, number>();
        if (params.rollMode === 'sequential') {
          let cursor = Math.max(1, params.startingRollNo ?? 1);
          orderedSelectedIds.forEach((id) => {
            nextRollMap.set(id, cursor);
            cursor += 1;
          });
        }

        const updatedStudents = prev.students.map((stu) => {
          if (!idSet.has(stu.id)) return stu;
          promotedCount += 1;

          const resolvedSection =
            params.targetSection === 'keep'
              ? targetClass.sections.includes(stu.section)
                ? stu.section
                : targetClass.sections[0] ?? 'A'
              : params.targetSection;

          return {
            ...stu,
            classId: targetClass.id,
            section: resolvedSection,
            session: params.targetSession.trim() || stu.session,
            rollNo:
              params.rollMode === 'sequential'
                ? nextRollMap.get(stu.id) ?? stu.rollNo
                : stu.rollNo,
            status: 'active' as const,
          };
        });

        return {
          ...prev,
          students: updatedStudents,
        };
      });

      return params.studentIds.length;
    },
    []
  );

  const saveCustomFeeHead = useCallback((customFee: CustomFeeHead) => {
    setState((prev) => {
      const exists = prev.customFeeHeads.some((f) => f.id === customFee.id);
      if (exists) {
        return {
          ...prev,
          customFeeHeads: prev.customFeeHeads.map((f) =>
            f.id === customFee.id ? customFee : f
          ),
        };
      }
      return {
        ...prev,
        customFeeHeads: [customFee, ...prev.customFeeHeads],
      };
    });
  }, []);

  const deleteCustomFeeHead = useCallback((customFeeId: string) => {
    setState((prev) => ({
      ...prev,
      customFeeHeads: prev.customFeeHeads.filter((f) => f.id !== customFeeId),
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
    collectMultiplePayments,
    createFeeInvoiceAndOptionalPay,
    generateMonthlyTuitionForClass,
    saveFeeRule,
    deleteFeeRule,
    applyFeeRuleBilling,
    saveCustomFeeHead,
    deleteCustomFeeHead,
    saveClass,
    deleteClass,
    promoteStudents,
    updateSettings,
    resetDemoData,
  };
}
