export type DepartmentColor = 'blue' | 'emerald' | 'amber' | 'violet' | 'teal' | 'rose';

export type FeeCategory = 'Admission' | 'Tuition' | 'Exam' | 'Lab' | 'Library' | 'Other';

export type PaymentMethod = 'Cash' | 'bKash' | 'Nagad' | 'Bank Transfer' | 'Card';

export type AttendanceStatus = 'present' | 'absent' | 'late';

export type LateFineType = 'fixed' | 'per_day';

export type NoticeTarget = 'both' | 'teacher' | 'student';

export type NoticePriority = 'normal' | 'important' | 'urgent';

export type AcademicYearStatus = 'active' | 'upcoming' | 'closed';

export interface AcademicYearConfig {
  id: string;
  name: string; // e.g. '2026-2027'
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
  status: AcademicYearStatus;
  createdAt: string;
}

export interface ClassPromotionLog {
  id: string;
  fromClassId: string;
  fromClassName: string;
  fromYear: string;
  toClassId: string | 'GRADUATE';
  toClassName: string;
  toYear: string;
  studentCount: number;
  promotedAt: string;
}

export interface ScrollingNotice {
  id: string;
  title: string;
  message: string;
  target: NoticeTarget;
  priority: NoticePriority;
  isActive: boolean;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type NavTab =
  | 'overview'
  | 'admissions'
  | 'new-admission'
  | 'student-lookup'
  | 'register'
  | 'sheet'
  | 'face-attendance'
  | 'exams'
  | 'question-maker'
  | 'id-cards'
  | 'certificates'
  | 'fees'
  | 'fee-reports'
  | 'fees-setup'
  | 'dues'
  | 'sms-center'
  | 'notifications'
  | 'website-control'
  | 'security'
  | 'backup'
  | 'setup';

export interface CollegeClass {
  id: string;
  name: string;
  code: string;
  department: string;
  academicYear?: string;
  sections: string[];
  seatCapacity: number;
  color: DepartmentColor;
  admissionFee: number;
  monthlyTuition: number;
  examFee: number;
  labFee: number;
}

export interface FeeRule {
  id: string;
  classId: string; // specific classId or 'all'
  section: string; // specific section e.g. 'A' or 'all'
  academicYear: string; // e.g. '2026-2027' or 'all'
  admissionFee: number;
  monthlyTuition: number;
  examFee: number;
  labFee: number;
  libraryFee: number;
  lateFineEnabled: boolean;
  lateFineType: LateFineType;
  lateFineAmount: number;
  lateFineMaxCap: number;
  graceDays: number;
  notes?: string;
  updatedAt: string;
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
  faceDescriptor?: number[];
  faceEnrolledAt?: string;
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
  lateFineApplied?: number;
}

export interface FeeTransactionLineItem {
  invoiceId: string;
  title: string;
  category: FeeCategory;
  billingMonth: string;
  grossAmount: number;
  discountBefore: number;
  waiverAppliedNow: number;
  lateFineAdded: number;
  previouslyPaid: number;
  paidNow: number;
  balanceAfter: number;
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
  lineItems?: FeeTransactionLineItem[];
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
  principalName?: string;
  principalSignatureUrl?: string;
  accountsOfficerName?: string;
  receiptFooterNote?: string;
  lateFineEnabled?: boolean;
  lateFineType?: LateFineType;
  lateFineAmount?: number;
  lateFineMaxCap?: number;
  graceDays?: number;
  notices?: ScrollingNotice[];
  academicYears?: AcademicYearConfig[];
  promotionLogs?: ClassPromotionLog[];
  websiteConfig?: WebsiteConfig;
}

export interface WebsiteHeroSlide {
  id: string;
  titleEn: string;
  titleBn: string;
  badgeEn: string;
  badgeBn: string;
  imageUrl?: string;
}

export interface WebsiteNoticeItem {
  id: string;
  titleEn: string;
  titleBn: string;
  detailsEn: string;
  detailsBn: string;
  date: string;
  category: 'Notice' | 'Admission' | 'Exam' | 'Event' | 'Recruitment';
  isTicker: boolean;
  isActive: boolean;
  imageUrl?: string;
}

export interface WebsiteGalleryItem {
  id: string;
  captionEn: string;
  captionBn: string;
  imageUrl: string;
}

export interface WebsiteVideoItem {
  id: string;
  titleEn: string;
  titleBn: string;
  videoUrl: string;
  date?: string;
}

export interface WebsiteGoverningMember {
  id: string;
  nameEn: string;
  nameBn: string;
  roleEn: string;
  roleBn: string;
  photoUrl?: string;
}

export interface WebsiteDownloadItem {
  id: string;
  titleEn: string;
  titleBn: string;
  category: 'Routine' | 'Syllabus' | 'Calendar' | 'Form';
  descriptionEn: string;
  descriptionBn: string;
  fileUrl?: string;
}

export interface WebsiteAdmissionInquiry {
  id: string;
  studentName: string;
  guardianName: string;
  phone: string;
  applyingClass: string;
  previousSchool?: string;
  message?: string;
  createdAt: string;
  status: 'new' | 'approved' | 'reviewed';
  approvedAt?: string;
  visitDate?: string;
  visitTime?: string;
  approvalNote?: string;
  approvalSmsSent?: boolean;
  phoneVerified?: boolean;
  verifiedAt?: string;
}

export interface PublicTeacherSummary {
  id: string;
  name: string;
  designation: string;
  department: string;
  subject: string;
  photoUrl?: string;
}

export interface PublicExamSummary {
  id: string;
  name: string;
  academicYear: string;
  subjects: {
    id: string;
    subjectName: string;
    examDate: string;
    startTime: string;
    endTime: string;
  }[];
}

export interface PublicWebsiteData {
  studentCount: number;
  teacherCount: number;
  classCount: number;
  teachers: PublicTeacherSummary[];
  exams: PublicExamSummary[];
  classNames: string[];
}

export interface WebsiteAcademicCard {
  id: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
}

export interface WebsiteConfig {
  enabled: boolean;
  defaultLanguage: 'bn' | 'en';
  themeColor: string;
  schoolCode?: string;
  collegeCode?: string;
  establishedYear?: string;
  admissionButtonLabelEn: string;
  admissionButtonLabelBn: string;
  admissionNoticeTitleEn: string;
  admissionNoticeTitleBn: string;
  admissionNoticeBodyEn: string;
  admissionNoticeBodyBn: string;
  heroSlides: WebsiteHeroSlide[];
  aboutTitleEn: string;
  aboutTitleBn: string;
  aboutBodyEn: string;
  aboutBodyBn: string;
  historyEn?: string;
  historyBn?: string;
  missionEn?: string;
  missionBn?: string;
  aboutImageUrl?: string;
  chairmanName?: string;
  chairmanDesignationEn?: string;
  chairmanDesignationBn?: string;
  chairmanMessageTitleEn?: string;
  chairmanMessageTitleBn?: string;
  chairmanMessageEn?: string;
  chairmanMessageBn?: string;
  chairmanPhotoUrl?: string;
  principalMessageTitleEn: string;
  principalMessageTitleBn: string;
  principalMessageEn: string;
  principalMessageBn: string;
  principalPhotoUrl?: string;
  dressCodeTitleEn: string;
  dressCodeTitleBn: string;
  dressCodeBodyEn: string;
  dressCodeBodyBn: string;
  academicCards: WebsiteAcademicCard[];
  governingBody?: WebsiteGoverningMember[];
  downloads?: WebsiteDownloadItem[];
  videos?: WebsiteVideoItem[];
  inquiries?: WebsiteAdmissionInquiry[];
  notices: WebsiteNoticeItem[];
  gallery: WebsiteGalleryItem[];
  contactOfficeHoursEn: string;
  contactOfficeHoursBn: string;
  footerNoteEn: string;
  footerNoteBn: string;
  statStudentsLabelEn?: string;
  statStudentsLabelBn?: string;
  statStudentsValue?: string;
  statTeachersLabelEn?: string;
  statTeachersLabelBn?: string;
  statTeachersValue?: string;
  statClassesLabelEn?: string;
  statClassesLabelBn?: string;
  statClassesValue?: string;
  statEstablishedLabelEn?: string;
  statEstablishedLabelBn?: string;
  statEstablishedValue?: string;
}

export interface CustomFeeHead {
  id: string;
  name: string;
  category: FeeCategory;
  amount: number;
  classId: string; // specific classId or 'all'
  section: string; // specific section or 'all'
  academicYear: string; // specific year or 'all'
  billingMonth?: string;
  dueDate?: string;
  createdAt: string;
}

export interface ExamSubjectSchedule {
  id: string;
  subjectName: string;
  subjectCode?: string;
  examDate: string; // YYYY-MM-DD
  startTime: string; // e.g. '10:00 AM'
  endTime: string; // e.g. '01:00 PM'
  fullMarks?: number;
  passMarks?: number;
  assignedTeacherId?: string;
}

export interface ExamSeatAllocation {
  studentId: string;
  seatNo: string; // e.g. 'S-01'
}

export interface ExamRoomAssignment {
  id: string;
  roomNo: string;
  roomName?: string;
  capacity: number;
  seatsPerBench: number;
  allocations: ExamSeatAllocation[];
}

export interface ExamConfig {
  id: string;
  name: string;
  academicYear: string;
  classIds: string[];
  subjects: ExamSubjectSchedule[];
  rooms: ExamRoomAssignment[];
  instructions?: string;
  createdAt: string;
  marks?: Record<string, Record<string, number>>; // studentId -> subjectId -> mark
  isPublished?: boolean;
  publishedAt?: string;
}

export interface Teacher {
  id: string;
  teacherCode: string;
  name: string;
  designation: string;
  department: string;
  subject: string;
  qualification?: string;
  phone: string;
  emergencyPhone?: string;
  email: string;
  address: string;
  bloodGroup: string;
  dateOfBirth?: string;
  joiningDate: string;
  photoUrl?: string;
  status: 'active' | 'inactive';
  hasPassword?: boolean;
  passwordUpdatedAt?: string;
}

export type UserRole = 'admin' | 'teacher' | 'student';

export interface AuthUser {
  role: UserRole;
  id: string;
  code: string;
  name: string;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
}

export type QuestionPaperType = 'mcq' | 'cq' | 'both';

export type QuestionPaperLanguage = 'en' | 'bn';

export interface McqQuestionItem {
  id: string;
  question: string;
  options: [string, string, string, string];
  correctIndex?: number;
  marks: number;
}

export interface CqSubQuestion {
  label: string;
  prompt: string;
  marks: number;
}

export interface CqQuestionItem {
  id: string;
  stimulus: string;
  subQuestions: CqSubQuestion[];
}

export interface QuestionPaper {
  id: string;
  title: string;
  paperType: QuestionPaperType;
  languageMode: QuestionPaperLanguage;
  academicYear: string;
  classId: string;
  classNameOverride?: string;
  subjectName: string;
  subjectCode?: string;
  examDate?: string;
  durationText: string;
  setCode?: string;
  instructions?: string;
  mcqSectionTitle?: string;
  cqSectionTitle?: string;
  cqInstruction?: string;
  mcqColumns?: 1 | 2;
  mcqQuestions: McqQuestionItem[];
  cqQuestions: CqQuestionItem[];
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CollegeState {
  settings: CollegeSettings;
  classes: CollegeClass[];
  feeRules: FeeRule[];
  customFeeHeads: CustomFeeHead[];
  students: Student[];
  teachers: Teacher[];
  invoices: FeeInvoice[];
  transactions: FeeTransaction[];
  attendance: AttendanceRecord[];
  exams: ExamConfig[];
  questionPapers?: QuestionPaper[];
}

export type SmsAuthMode = 'bearer' | 'api_key' | 'both';

export type SmsLogType =
  | 'late'
  | 'absent'
  | 'due'
  | 'fee'
  | 'admission'
  | 'certificate'
  | 'campaign'
  | 'test';

export type SmsLogStatus = 'sent' | 'failed';

export interface SmsStatusPublic {
  configured: boolean;
  autoLateSmsEnabled: boolean;
  autoAbsentSmsEnabled: boolean;
  autoFeePaidSmsEnabled: boolean;
  autoAdmissionSmsEnabled?: boolean;
  lateTemplate: string;
  absentTemplate: string;
  dueTemplate: string;
  feePaidTemplate: string;
  admissionTemplate?: string;
  smsFooter: string;
  lateEntryCutoffTime: string;
  serverNowMs?: number;
}

export interface SmsConfigPublic {
  hasApiKey: boolean;
  maskedApiKey: string;
  hasApiSecret: boolean;
  maskedApiSecret: string;
  senderId: string;
  endpointUrl: string;
  campaignEndpointUrl: string;
  authMode: SmsAuthMode;
  autoLateSmsEnabled: boolean;
  autoAbsentSmsEnabled: boolean;
  autoFeePaidSmsEnabled: boolean;
  autoAdmissionSmsEnabled?: boolean;
  lateTemplate: string;
  absentTemplate: string;
  dueTemplate: string;
  feePaidTemplate: string;
  admissionTemplate?: string;
  smsFooter: string;
  lateEntryCutoffTime: string;
  envOverrides: {
    apiKey: boolean;
    apiSecret: boolean;
    senderId: boolean;
    endpointUrl: boolean;
    campaignEndpointUrl: boolean;
  };
  persistenceMode?: 'env' | 'supabase' | 'temporary';
  supabaseReady?: boolean;
  supabaseNeedsSql?: boolean;
  hasServiceRole?: boolean;
  envApiKeySet?: boolean;
  envApiSecretSet?: boolean;
  settingsSyncedToDb?: boolean;
  hasEncryptionMismatch?: boolean;
  supabaseError?: string;
  serverNowMs?: number;
  updatedAt: string | null;
}

export interface SmsConfigUpdatePayload {
  apiKey?: string;
  clearApiKey?: boolean;
  apiSecret?: string;
  clearApiSecret?: boolean;
  senderId?: string;
  endpointUrl?: string;
  campaignEndpointUrl?: string;
  authMode?: SmsAuthMode;
  autoLateSmsEnabled?: boolean;
  autoAbsentSmsEnabled?: boolean;
  autoFeePaidSmsEnabled?: boolean;
  autoAdmissionSmsEnabled?: boolean;
  lateTemplate?: string;
  absentTemplate?: string;
  dueTemplate?: string;
  feePaidTemplate?: string;
  admissionTemplate?: string;
  smsFooter?: string;
  lateEntryCutoffTime?: string;
}

export interface SmsBalanceInfo {
  ok: boolean;
  balance?: number;
  currency?: string;
  clientEmail?: string;
  error?: string;
}

export interface SmsSenderOption {
  sender_id: string;
  rate_bdt?: number;
  unicode?: boolean;
}

export interface SmsSendersInfo {
  ok: boolean;
  default_sender?: string;
  senders: SmsSenderOption[];
  error?: string;
}

export interface SmsLogEntry {
  id: string;
  createdAt: string;
  to: string;
  recipientName?: string;
  message: string;
  type: SmsLogType;
  status: SmsLogStatus;
  httpStatus?: number;
  providerResponse?: string;
  error?: string;
  parts: number;
  attempts?: number;
}

export interface SmsSendResult {
  ok: boolean;
  status?: number;
  error?: string;
  skipped?: boolean;
  log?: SmsLogEntry;
  providerResponse?: string;
  attempts?: number;
}

export interface SmsCampaignRecipient {
  to: string;
  name?: string;
}

export interface SmsCampaignResult {
  ok: boolean;
  total: number;
  sent: number;
  failed: number;
  usedCampaignEndpoint: boolean;
  error?: string;
  logs: SmsLogEntry[];
}

export type StudentCertificateType = 'prottoyon' | 'tc';

export interface IssuedCertificateRecord {
  id: string;
  type: StudentCertificateType;
  language: 'bn' | 'en';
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
  academicResult?: string;
  customBody?: string;
  admissionDate?: string;
  leavingDate?: string;
  reasonForLeaving?: string;
  duesStatus?: string;
  promotionStatus?: string;
  remarks?: string;
  smsSent: boolean;
  smsError?: string;
  createdAt: string;
}
