import type { CollegeState } from '../types/college.ts';

export const INITIAL_COLLEGE_STATE: CollegeState = {
  settings: {
    collegeName: 'CampusLedger Institution',
    collegeSubtitle: 'Academic & Accounts Management',
    currencySymbol: '৳',
    academicSession: '2026-2027',
    address: '',
    phone: '',
    email: '',
    website: '',
    eiinCode: '',
    principalName: '',
    principalSignatureUrl: '',
    accountsOfficerName: '',
    receiptFooterNote:
      'Official computer-generated fee receipt. Please retain for future verification.',
    lateFineEnabled: false,
    lateFineType: 'fixed',
    lateFineAmount: 0,
    lateFineMaxCap: 0,
    graceDays: 0,
  },
  feeRules: [],
  customFeeHeads: [],
  classes: [],
  students: [],
  teachers: [],
  invoices: [],
  transactions: [],
  attendance: [],
  exams: [],
};
