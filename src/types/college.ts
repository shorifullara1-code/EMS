export type DepartmentColor = 'blue' | 'emerald' | 'amber' | 'violet' | 'teal' | 'rose';

export type FeeCategory = 'Admission' | 'Tuition' | 'Exam' | 'Lab' | 'Library' | 'Other';

export type PaymentMethod = 'Cash' | 'bKash' | 'Nagad' | 'Bank Transfer' | 'Card';

export type AttendanceStatus = 'present' | 'absent' | 'late';

export type NavTab =
  | 'overview'
  | 'admissions'
  | 'register'
  | 'sheet'
  | 'fees'
  | 'dues'
  | 'setup';

export interface CollegeClass {
  id: string;
  name: string;
  code: string;
  department: string;
  sections: string[];
  seatCapacity: number;
  color: DepartmentColor;
  admissionFee: number;
  monthlyTuition: number;
  examFee: number;
  labFee: number;
}

export interface Student {
  id: string;
  studentCode: string;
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
  status: 'active' | 'inactive' | 'graduated';
  photoUrl?: string;
  notes?: string;
}

export interface FeeInvoice {
  id: string;
  studentId: string;
  classId: string;
  title: string;
  category: FeeCategory;
  billingMonth: string;
  totalAmount: number;
  discount: number;
  paidAmount: number;
  dueDate: string;
  createdAt: string;
  status: 'paid' | 'partial' | 'due';
}

export interface FeeTransaction {
  id: string;
  receiptNo: string;
  studentId: string;
  invoiceId: string;
  invoiceTitle: string;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  paidAt: string;
  paidTime?: string;
  collectedBy: string;
  remarks?: string;
  feeSnapshot?: {
    category: FeeCategory;
    billingMonth: string;
    grossAmount: number;
    discount: number;
    previouslyPaid: number;
    balanceAfter: number;
  };
}

export interface AttendanceRecord {
  id: string; // `${date}_${classId}_${section}`
  date: string; // YYYY-MM-DD
  classId: string;
  section: string;
  entries: Record<string, AttendanceStatus>;
  updatedAt: string;
}

export interface CollegeSettings {
  collegeName: string;
  collegeSubtitle: string;
  currencySymbol: string;
  academicSession: string;
  address: string;
  phone: string;
  email?: string;
  website?: string;
  eiinCode?: string;
  logoUrl?: string;
  receiptFooterNote?: string;
}

export interface CollegeState {
  settings: CollegeSettings;
  classes: CollegeClass[];
  students: Student[];
  invoices: FeeInvoice[];
  transactions: FeeTransaction[];
  attendance: AttendanceRecord[];
}
