-- ============================================================================
-- CampusLedger - Complete Supabase PostgreSQL Schema & Initial Seed Data
-- Run this entire script inside your Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

-- 1. Helper Trigger Function for Automatic updated_at Timestamps
CREATE OR REPLACE FUNCTION public.set_updated_at_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 2. Core Tables
-- ============================================================================

-- 2.1 Institution Settings (Singleton Row: id = 'default')
CREATE TABLE IF NOT EXISTS public.college_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  college_name TEXT NOT NULL,
  college_subtitle TEXT NOT NULL DEFAULT '',
  currency_symbol TEXT NOT NULL DEFAULT '৳',
  academic_session TEXT NOT NULL DEFAULT '2026-2027',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT,
  website TEXT,
  eiin_code TEXT,
  logo_url TEXT,
  principal_name TEXT,
  principal_signature_url TEXT,
  accounts_officer_name TEXT,
  receipt_footer_note TEXT,
  late_fine_enabled BOOLEAN NOT NULL DEFAULT true,
  late_fine_type TEXT NOT NULL DEFAULT 'fixed' CHECK (late_fine_type IN ('fixed', 'per_day')),
  late_fine_amount INTEGER NOT NULL DEFAULT 100 CHECK (late_fine_amount >= 0),
  late_fine_max_cap INTEGER NOT NULL DEFAULT 500 CHECK (late_fine_max_cap >= 0),
  grace_days INTEGER NOT NULL DEFAULT 3 CHECK (grace_days >= 0),
  notices_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  academic_years_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  promotion_logs_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  question_papers_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  website_config_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_college_settings_updated_at ON public.college_settings;
CREATE TRIGGER trg_college_settings_updated_at
  BEFORE UPDATE ON public.college_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

-- 2.1b Academic Years / Sessions
CREATE TABLE IF NOT EXISTS public.academic_years (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  start_date TEXT,
  end_date TEXT,
  is_current BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'upcoming', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_academic_years_updated_at ON public.academic_years;
CREATE TRIGGER trg_academic_years_updated_at
  BEFORE UPDATE ON public.academic_years
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

-- 2.2 Academic Classes / Departments (Scoped by Academic Year)
CREATE TABLE IF NOT EXISTS public.college_classes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  department TEXT NOT NULL,
  academic_year TEXT NOT NULL DEFAULT '2026-2027',
  sections TEXT[] NOT NULL DEFAULT ARRAY['A']::TEXT[],
  seat_capacity INTEGER NOT NULL DEFAULT 50 CHECK (seat_capacity > 0),
  color TEXT NOT NULL DEFAULT 'blue' CHECK (color IN ('blue', 'emerald', 'amber', 'violet', 'teal', 'rose')),
  admission_fee INTEGER NOT NULL DEFAULT 0 CHECK (admission_fee >= 0),
  monthly_tuition INTEGER NOT NULL DEFAULT 0 CHECK (monthly_tuition >= 0),
  exam_fee INTEGER NOT NULL DEFAULT 0 CHECK (exam_fee >= 0),
  lab_fee INTEGER NOT NULL DEFAULT 0 CHECK (lab_fee >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (code, academic_year)
);

CREATE INDEX IF NOT EXISTS idx_college_classes_academic_year ON public.college_classes(academic_year);

DROP TRIGGER IF EXISTS trg_college_classes_updated_at ON public.college_classes;
CREATE TRIGGER trg_college_classes_updated_at
  BEFORE UPDATE ON public.college_classes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

-- 2.2b Year-End Class Promotion History
CREATE TABLE IF NOT EXISTS public.class_promotions (
  id TEXT PRIMARY KEY,
  from_class_id TEXT NOT NULL,
  from_class_name TEXT NOT NULL,
  from_year TEXT NOT NULL,
  to_class_id TEXT NOT NULL,
  to_class_name TEXT NOT NULL,
  to_year TEXT NOT NULL,
  student_count INTEGER NOT NULL DEFAULT 0 CHECK (student_count >= 0),
  promoted_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_class_promotions_years ON public.class_promotions(from_year, to_year);

-- 2.3 Fee Rules (Class / Section / Academic Year Fee Schedules & Late Fines)
CREATE TABLE IF NOT EXISTS public.fee_rules (
  id TEXT PRIMARY KEY,
  class_id TEXT NOT NULL DEFAULT 'all',
  section TEXT NOT NULL DEFAULT 'all',
  academic_year TEXT NOT NULL DEFAULT 'all',
  admission_fee INTEGER NOT NULL DEFAULT 0 CHECK (admission_fee >= 0),
  monthly_tuition INTEGER NOT NULL DEFAULT 0 CHECK (monthly_tuition >= 0),
  exam_fee INTEGER NOT NULL DEFAULT 0 CHECK (exam_fee >= 0),
  lab_fee INTEGER NOT NULL DEFAULT 0 CHECK (lab_fee >= 0),
  library_fee INTEGER NOT NULL DEFAULT 0 CHECK (library_fee >= 0),
  late_fine_enabled BOOLEAN NOT NULL DEFAULT true,
  late_fine_type TEXT NOT NULL DEFAULT 'fixed' CHECK (late_fine_type IN ('fixed', 'per_day')),
  late_fine_amount INTEGER NOT NULL DEFAULT 0 CHECK (late_fine_amount >= 0),
  late_fine_max_cap INTEGER NOT NULL DEFAULT 0 CHECK (late_fine_max_cap >= 0),
  grace_days INTEGER NOT NULL DEFAULT 0 CHECK (grace_days >= 0),
  notes TEXT,
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 2.4 Custom Fee Heads (Admin-defined named fees)
CREATE TABLE IF NOT EXISTS public.custom_fee_heads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Admission', 'Tuition', 'Exam', 'Lab', 'Library', 'Other')),
  amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  class_id TEXT NOT NULL DEFAULT 'all',
  section TEXT NOT NULL DEFAULT 'all',
  academic_year TEXT NOT NULL DEFAULT 'all',
  billing_month TEXT,
  due_date TEXT,
  created_at TEXT NOT NULL DEFAULT ''
);

-- 2.5 Students
CREATE TABLE IF NOT EXISTS public.students (
  id TEXT PRIMARY KEY,
  student_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  father_name TEXT NOT NULL DEFAULT '',
  mother_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  guardian_phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  date_of_birth TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'Male' CHECK (gender IN ('Male', 'Female', 'Other')),
  blood_group TEXT NOT NULL DEFAULT 'O+',
  class_id TEXT NOT NULL REFERENCES public.college_classes(id) ON DELETE CASCADE,
  section TEXT NOT NULL DEFAULT 'A',
  roll_no INTEGER NOT NULL DEFAULT 1,
  session TEXT NOT NULL DEFAULT '2026-2027',
  admission_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'graduated')),
  photo_url TEXT,
  face_descriptor JSONB,
  face_enrolled_at TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_students_updated_at ON public.students;
CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

CREATE INDEX IF NOT EXISTS idx_students_class_section ON public.students(class_id, section);
CREATE INDEX IF NOT EXISTS idx_students_status ON public.students(status);
CREATE INDEX IF NOT EXISTS idx_students_code ON public.students(student_code);
CREATE INDEX IF NOT EXISTS idx_students_code_upper ON public.students (UPPER(TRIM(student_code)));

-- 2.6 Teachers / Faculty
CREATE TABLE IF NOT EXISTS public.teachers (
  id TEXT PRIMARY KEY,
  teacher_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  qualification TEXT,
  phone TEXT NOT NULL DEFAULT '',
  emergency_phone TEXT,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  blood_group TEXT NOT NULL DEFAULT 'O+',
  date_of_birth TEXT,
  joining_date TEXT NOT NULL DEFAULT '',
  photo_url TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  has_password BOOLEAN NOT NULL DEFAULT false,
  password_updated_at TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_teachers_updated_at ON public.teachers;
CREATE TRIGGER trg_teachers_updated_at
  BEFORE UPDATE ON public.teachers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

CREATE INDEX IF NOT EXISTS idx_teachers_code ON public.teachers(teacher_code);
CREATE INDEX IF NOT EXISTS idx_teachers_status ON public.teachers(status);

-- 2.7 Fee Invoices
CREATE TABLE IF NOT EXISTS public.fee_invoices (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  class_id TEXT NOT NULL REFERENCES public.college_classes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Admission', 'Tuition', 'Exam', 'Lab', 'Library', 'Other')),
  billing_month TEXT NOT NULL,
  total_amount INTEGER NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  discount INTEGER NOT NULL DEFAULT 0 CHECK (discount >= 0),
  paid_amount INTEGER NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  due_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'due' CHECK (status IN ('paid', 'partial', 'due')),
  late_fine_applied INTEGER NOT NULL DEFAULT 0 CHECK (late_fine_applied >= 0)
);

CREATE INDEX IF NOT EXISTS idx_fee_invoices_student ON public.fee_invoices(student_id);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_class ON public.fee_invoices(class_id);
CREATE INDEX IF NOT EXISTS idx_fee_invoices_status ON public.fee_invoices(status);

-- 2.8 Fee Transactions / Receipts
CREATE TABLE IF NOT EXISTS public.fee_transactions (
  id TEXT PRIMARY KEY,
  receipt_no TEXT NOT NULL UNIQUE,
  student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  invoice_id TEXT NOT NULL REFERENCES public.fee_invoices(id) ON DELETE CASCADE,
  invoice_title TEXT NOT NULL,
  amount_paid INTEGER NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'bKash', 'Nagad', 'Bank Transfer', 'Card')),
  paid_at TEXT NOT NULL,
  paid_time TEXT,
  collected_by TEXT NOT NULL DEFAULT 'Accounts Desk',
  remarks TEXT,
  fee_snapshot JSONB,
  line_items JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fee_transactions_student ON public.fee_transactions(student_id);
CREATE INDEX IF NOT EXISTS idx_fee_transactions_invoice ON public.fee_transactions(invoice_id);
CREATE INDEX IF NOT EXISTS idx_fee_transactions_paid_at ON public.fee_transactions(paid_at);

-- 2.9 Daily Class Attendance Records
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  class_id TEXT NOT NULL REFERENCES public.college_classes(id) ON DELETE CASCADE,
  section TEXT NOT NULL,
  entries JSONB NOT NULL DEFAULT '{}'::JSONB,
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_attendance_date_class ON public.attendance_records(date, class_id, section);

-- 2.10 Exams
CREATE TABLE IF NOT EXISTS public.exams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  class_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  instructions TEXT,
  created_at TEXT NOT NULL DEFAULT '',
  marks JSONB,
  is_published BOOLEAN DEFAULT false,
  published_at TEXT
);

-- 2.11 Exam Subjects & Schedule
CREATE TABLE IF NOT EXISTS public.exam_subjects (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  subject_name TEXT NOT NULL,
  subject_code TEXT,
  exam_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  full_marks INTEGER DEFAULT 100,
  pass_marks INTEGER DEFAULT 33,
  assigned_teacher_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_exam_subjects_exam ON public.exam_subjects(exam_id);

-- 2.12 Exam Rooms
CREATE TABLE IF NOT EXISTS public.exam_rooms (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  room_no TEXT NOT NULL,
  room_name TEXT,
  capacity INTEGER NOT NULL DEFAULT 30 CHECK (capacity > 0),
  seats_per_bench INTEGER NOT NULL DEFAULT 2 CHECK (seats_per_bench > 0),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_exam_rooms_exam ON public.exam_rooms(exam_id);

-- 2.13 Exam Room Seat Allocations
CREATE TABLE IF NOT EXISTS public.exam_seat_allocations (
  id TEXT PRIMARY KEY,
  exam_id TEXT NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
  room_id TEXT NOT NULL REFERENCES public.exam_rooms(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  seat_no TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_exam_seats_room ON public.exam_seat_allocations(room_id);
CREATE INDEX IF NOT EXISTS idx_exam_seats_student ON public.exam_seat_allocations(student_id);

-- 2.14 Private Auth Credential Tables (Protected: Service Role Only)
CREATE TABLE IF NOT EXISTS public.auth_teacher_credentials (
  teacher_code TEXT PRIMARY KEY,
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.auth_admin_credentials (
  id TEXT PRIMARY KEY DEFAULT 'admin',
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 2.15 Private SMS Gateway Config & Logs Table (Protected: Service Role Only)
CREATE TABLE IF NOT EXISTS public.sms_gateway_config (
  id TEXT PRIMARY KEY DEFAULT 'default',
  config_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  logs_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. Row Level Security (RLS) Configuration
-- ============================================================================

ALTER TABLE public.college_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.college_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_fee_heads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_seat_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_teacher_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_admin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_gateway_config ENABLE ROW LEVEL SECURITY;

-- Note: Keep SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY
-- strictly on the server (server.ts). Never expose them in browser code.
-- When you add SUPABASE_SERVICE_ROLE_KEY in server secrets, you may drop the
-- anon policies below so only the backend service_role can query tables.

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'college_settings',
    'academic_years',
    'college_classes',
    'class_promotions',
    'fee_rules',
    'custom_fee_heads',
    'students',
    'teachers',
    'fee_invoices',
    'fee_transactions',
    'attendance_records',
    'exams',
    'exam_subjects',
    'exam_rooms',
    'exam_seat_allocations'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Allow server backend access" ON public.%I;', tbl);
    EXECUTE format(
      'CREATE POLICY "Allow server backend access" ON public.%I FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);',
      tbl
    );
  END LOOP;
END
$$;

-- Private password hash tables have NO anon policies (service_role only).
DROP POLICY IF EXISTS "Service role only teacher auth" ON public.auth_teacher_credentials;
CREATE POLICY "Service role only teacher auth" ON public.auth_teacher_credentials
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role only admin auth" ON public.auth_admin_credentials;
CREATE POLICY "Service role only admin auth" ON public.auth_admin_credentials
  FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Service role only sms gateway config" ON public.sms_gateway_config;
CREATE POLICY "Service role only sms gateway config" ON public.sms_gateway_config
  FOR ALL TO service_role USING (true) WITH CHECK (true);

GRANT ALL ON public.sms_gateway_config TO service_role;

-- Explicit schema & table privileges so backend API requests succeed cleanly
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.college_settings,
  public.academic_years,
  public.college_classes,
  public.class_promotions,
  public.fee_rules,
  public.custom_fee_heads,
  public.students,
  public.teachers,
  public.fee_invoices,
  public.fee_transactions,
  public.attendance_records,
  public.exams,
  public.exam_subjects,
  public.exam_rooms,
  public.exam_seat_allocations
TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;

-- ============================================================================
-- 4. Default Institution Settings Row (No Demo Data)
-- ============================================================================

INSERT INTO public.college_settings (
  id, college_name, college_subtitle, currency_symbol, academic_session,
  address, phone, email, website, eiin_code, receipt_footer_note,
  late_fine_enabled, late_fine_type, late_fine_amount, late_fine_max_cap, grace_days
) VALUES (
  'default',
  'CampusLedger Institution',
  'Academic & Accounts Management',
  '৳',
  '2026-2027',
  '',
  '',
  '',
  '',
  '',
  'Official computer-generated fee receipt. Please retain for future verification.',
  false, 'fixed', 0, 0, 0
) ON CONFLICT (id) DO NOTHING;

-- Safe schema upgrades for existing databases
ALTER TABLE public.college_settings
  ADD COLUMN IF NOT EXISTS principal_name TEXT,
  ADD COLUMN IF NOT EXISTS principal_signature_url TEXT,
  ADD COLUMN IF NOT EXISTS accounts_officer_name TEXT,
  ADD COLUMN IF NOT EXISTS notices_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS academic_years_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS promotion_logs_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS question_papers_json JSONB NOT NULL DEFAULT '[]'::JSONB,
  ADD COLUMN IF NOT EXISTS website_config_json JSONB NOT NULL DEFAULT '{}'::JSONB,
  ADD COLUMN IF NOT EXISTS sms_settings_json JSONB NOT NULL DEFAULT '{}'::JSONB;

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS photo_url TEXT,
  ADD COLUMN IF NOT EXISTS face_descriptor JSONB,
  ADD COLUMN IF NOT EXISTS face_enrolled_at TEXT;

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS photo_url TEXT;

ALTER TABLE public.college_classes
  ADD COLUMN IF NOT EXISTS academic_year TEXT NOT NULL DEFAULT '2026-2027';

ALTER TABLE public.college_classes
  DROP CONSTRAINT IF EXISTS college_classes_code_key;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'college_classes_code_academic_year_key'
  ) THEN
    ALTER TABLE public.college_classes
      ADD CONSTRAINT college_classes_code_academic_year_key UNIQUE (code, academic_year);
  END IF;
END
$$;

INSERT INTO public.academic_years (id, name, is_current, status)
VALUES ('ay-2026-2027', '2026-2027', true, 'active')
ON CONFLICT (name) DO NOTHING;
