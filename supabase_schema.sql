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
  receipt_footer_note TEXT,
  late_fine_enabled BOOLEAN NOT NULL DEFAULT true,
  late_fine_type TEXT NOT NULL DEFAULT 'fixed' CHECK (late_fine_type IN ('fixed', 'per_day')),
  late_fine_amount INTEGER NOT NULL DEFAULT 100 CHECK (late_fine_amount >= 0),
  late_fine_max_cap INTEGER NOT NULL DEFAULT 500 CHECK (late_fine_max_cap >= 0),
  grace_days INTEGER NOT NULL DEFAULT 3 CHECK (grace_days >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_college_settings_updated_at ON public.college_settings;
CREATE TRIGGER trg_college_settings_updated_at
  BEFORE UPDATE ON public.college_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

-- 2.2 Academic Classes / Departments
CREATE TABLE IF NOT EXISTS public.college_classes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL,
  sections TEXT[] NOT NULL DEFAULT ARRAY['A']::TEXT[],
  seat_capacity INTEGER NOT NULL DEFAULT 50 CHECK (seat_capacity > 0),
  color TEXT NOT NULL DEFAULT 'blue' CHECK (color IN ('blue', 'emerald', 'amber', 'violet', 'teal', 'rose')),
  admission_fee INTEGER NOT NULL DEFAULT 0 CHECK (admission_fee >= 0),
  monthly_tuition INTEGER NOT NULL DEFAULT 0 CHECK (monthly_tuition >= 0),
  exam_fee INTEGER NOT NULL DEFAULT 0 CHECK (exam_fee >= 0),
  lab_fee INTEGER NOT NULL DEFAULT 0 CHECK (lab_fee >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_college_classes_updated_at ON public.college_classes;
CREATE TRIGGER trg_college_classes_updated_at
  BEFORE UPDATE ON public.college_classes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at_timestamp();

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
  created_at TEXT NOT NULL DEFAULT ''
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

-- ============================================================================
-- 3. Row Level Security (RLS) Configuration
-- ============================================================================

ALTER TABLE public.college_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.college_classes ENABLE ROW LEVEL SECURITY;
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
    'college_classes',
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

-- ============================================================================
-- 4. Initial Seed Data (Idempotent — safe to run multiple times)
-- ============================================================================

INSERT INTO public.college_settings (
  id, college_name, college_subtitle, currency_symbol, academic_session,
  address, phone, email, website, eiin_code, receipt_footer_note,
  late_fine_enabled, late_fine_type, late_fine_amount, late_fine_max_cap, grace_days
) VALUES (
  'default',
  'Metropolitan Model College',
  'Higher Secondary & Honours Campus',
  '৳',
  '2026-2027',
  '42 College Road, Academic Enclave',
  '+880 1711-004820',
  'accounts@metropolitancollege.edu',
  'www.metropolitancollege.edu',
  'EIIN-108452',
  'Official computer-generated fee receipt. Please retain for future verification.',
  true, 'fixed', 100, 500, 3
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.college_classes (
  id, name, code, department, sections, seat_capacity, color,
  admission_fee, monthly_tuition, exam_fee, lab_fee
) VALUES
  ('cls_xi_sci', 'Class XI - Science', 'XI-SCI', 'Science', ARRAY['A','B'], 60, 'blue', 8500, 2200, 1200, 800),
  ('cls_xi_com', 'Class XI - Business Studies', 'XI-BUS', 'Business', ARRAY['A'], 50, 'emerald', 7500, 1800, 1000, 300),
  ('cls_xii_sci', 'Class XII - Science', 'XII-SCI', 'Science', ARRAY['A','B'], 60, 'violet', 8500, 2400, 1500, 900),
  ('cls_bsc_cse', 'B.Sc. (Hons) CSE', 'BSC-CSE', 'Computer Science', ARRAY['A'], 45, 'teal', 15000, 4200, 2000, 1500),
  ('cls_bba_mgt', 'BBA (Hons) Management', 'BBA-MGT', 'Management', ARRAY['A'], 45, 'amber', 12500, 3600, 1800, 600)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.fee_rules (
  id, class_id, section, academic_year, admission_fee, monthly_tuition,
  exam_fee, lab_fee, library_fee, late_fine_enabled, late_fine_type,
  late_fine_amount, late_fine_max_cap, grace_days, notes, updated_at
) VALUES
  ('rule_xi_sci_all_26', 'cls_xi_sci', 'all', '2026-2027', 8500, 2200, 1200, 800, 500, true, 'per_day', 15, 300, 5, 'Science wing standard 2026-2027 fee schedule', '2026-11-01'),
  ('rule_xi_com_a_26', 'cls_xi_com', 'A', '2026-2027', 7500, 1800, 1000, 300, 400, true, 'fixed', 100, 100, 3, 'Business Studies Sec A schedule', '2026-11-01'),
  ('rule_xii_sci_all_25', 'cls_xii_sci', 'all', '2025-2026', 8500, 2400, 1500, 900, 500, true, 'per_day', 20, 400, 5, 'HSC 2nd Year 2025-2026 batch', '2026-11-01'),
  ('rule_bsc_cse_a_26', 'cls_bsc_cse', 'A', '2026-2027', 15000, 4200, 2000, 1500, 800, true, 'per_day', 25, 500, 3, 'Honours CSE computing & lab schedule', '2026-11-01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.custom_fee_heads (
  id, name, category, amount, class_id, section, academic_year, billing_month, due_date, created_at
) VALUES
  ('cfh_id_card', 'College ID Card & Academic Diary', 'Library', 450, 'all', 'all', '2026-2027', '2026-12', '2026-12-15', '2026-11-01'),
  ('cfh_sports_fest', 'Annual Sports & Cultural Fee', 'Other', 600, 'all', 'all', 'all', '2026-12', '2026-12-20', '2026-11-01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.students (
  id, student_code, name, father_name, mother_name, phone, guardian_phone,
  email, address, date_of_birth, gender, blood_group, class_id, section,
  roll_no, session, admission_date, status
) VALUES
  ('stu_01', 'CL-2026-101', 'Tanvir Hasan', 'Kamrul Hasan', 'Salma Begum', '01712-345101', '01812-900101', 'tanvir.hasan@example.edu', 'House 14, Green Road', '2009-04-12', 'Male', 'O+', 'cls_xi_sci', 'A', 101, '2026-2027', '2026-07-05', 'active'),
  ('stu_02', 'CL-2026-102', 'Nusrat Jahan', 'Anisur Rahman', 'Rehana Akter', '01715-221102', '01911-440102', 'nusrat.j@example.edu', '28 Lake Circus, Kalabagan', '2009-08-19', 'Female', 'A+', 'cls_xi_sci', 'A', 102, '2026-2027', '2026-07-05', 'active'),
  ('stu_03', 'CL-2026-103', 'Mehedi Hassan', 'Shahidul Islam', 'Nasrin Sultana', '01614-887103', '01711-887103', 'mehedi.h@example.edu', 'Block C, Lalmatia', '2009-02-25', 'Male', 'B+', 'cls_xi_sci', 'A', 103, '2026-2027', '2026-07-08', 'active'),
  ('stu_04', 'CL-2026-104', 'Tasnim Tabassum', 'Mahbubur Rahman', 'Farida Yasmin', '01819-773104', '01716-773104', 'tasnim.t@example.edu', 'Road 7, Dhanmondi', '2009-11-03', 'Female', 'AB+', 'cls_xi_sci', 'B', 104, '2026-2027', '2026-07-10', 'active'),
  ('stu_05', 'CL-2026-201', 'Sakib Al Mahmud', 'Fazlul Haque', 'Monowara Begum', '01722-510201', '01822-510201', 'sakib.m@example.edu', 'Sector 4, Uttara', '2009-06-14', 'Male', 'O+', 'cls_xi_com', 'A', 201, '2026-2027', '2026-07-12', 'active'),
  ('stu_06', 'CL-2026-202', 'Farhana Yasmin', 'Nurul Amin', 'Roksana Parvin', '01914-633202', '01714-633202', 'farhana.y@example.edu', '19 Shantinagar', '2009-09-21', 'Female', 'A+', 'cls_xi_com', 'A', 202, '2026-2027', '2026-07-14', 'active'),
  ('stu_07', 'CL-2026-203', 'Imran Hossain', 'Delwar Hossain', 'Amena Khatun', '01733-921203', '01713-921203', 'imran.h@example.edu', 'Mirpur 10, Avenue 2', '2009-01-30', 'Male', 'B-', 'cls_xi_com', 'A', 203, '2026-2027', '2026-07-18', 'active'),
  ('stu_08', 'CL-2025-301', 'Sadia Afrin', 'Mizanur Rahman', 'Hosneara Begum', '01811-234301', '01711-234301', 'sadia.a@example.edu', 'Road 12, Banani', '2008-05-09', 'Female', 'O-', 'cls_xii_sci', 'A', 301, '2025-2026', '2025-07-04', 'active'),
  ('stu_09', 'CL-2025-302', 'Rafiqul Islam', 'Abdul Mannan', 'Shirin Akter', '01745-612302', '01945-612302', 'rafiq.i@example.edu', 'Azimpur Estate', '2008-07-17', 'Male', 'A+', 'cls_xii_sci', 'A', 302, '2025-2026', '2025-07-06', 'active'),
  ('stu_10', 'CL-2025-303', 'Maliha Chowdhury', 'Tareq Chowdhury', 'Nigar Sultana', '01678-119303', '01778-119303', 'maliha.c@example.edu', 'Bashundhara R/A, Block D', '2008-12-08', 'Female', 'B+', 'cls_xii_sci', 'B', 303, '2025-2026', '2025-07-09', 'active'),
  ('stu_11', 'CL-2026-401', 'Zayed Bin Karim', 'Rezaul Karim', 'Shamima Nasrin', '01755-801401', '01855-801401', 'zayed.k@example.edu', 'Mohammadpur Tajmahal Road', '2006-03-11', 'Male', 'O+', 'cls_bsc_cse', 'A', 401, '2026-2027', '2026-08-02', 'active'),
  ('stu_12', 'CL-2026-402', 'Anika Tabassum', 'Shafiqul Alam', 'Jahanara Begum', '01921-409402', '01721-409402', 'anika.t@example.edu', 'Eskaton Garden', '2006-10-28', 'Female', 'AB-', 'cls_bsc_cse', 'A', 402, '2026-2027', '2026-08-03', 'active'),
  ('stu_13', 'CL-2026-403', 'Nafis Ahmed', 'Monirul Ahmed', 'Tahmina Khatun', '01799-312403', '01899-312403', 'nafis.a@example.edu', 'Baily Road, Apt 4B', '2006-06-05', 'Male', 'A+', 'cls_bsc_cse', 'A', 403, '2026-2027', '2026-08-06', 'active'),
  ('stu_14', 'CL-2026-501', 'Raisa Rahman', 'Habibur Rahman', 'Laila Arjumand', '01844-550501', '01744-550501', 'raisa.r@example.edu', 'Gulshan 1, Road 21', '2006-08-15', 'Female', 'O+', 'cls_bba_mgt', 'A', 501, '2026-2027', '2026-08-10', 'active'),
  ('stu_15', 'CL-2026-502', 'Fardeen Kabir', 'Humayun Kabir', 'Sufia Begum', '01766-190502', '01666-190502', 'fardeen.k@example.edu', 'Mirpur DOHS, Ave 3', '2006-02-19', 'Male', 'B+', 'cls_bba_mgt', 'A', 502, '2026-2027', '2026-08-11', 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.teachers (
  id, teacher_code, name, designation, department, subject, qualification,
  phone, emergency_phone, email, address, blood_group, date_of_birth, joining_date, status
) VALUES
  ('tch_01', 'TCH-2026-01', 'Prof. Dr. Mahmudul Hasan', 'Principal & Professor', 'Physics', 'Quantum & Classical Physics', 'Ph.D. in Physics (DU)', '01711-100201', '01811-100201', 'principal@metropolitancollege.edu', 'Faculty Quarter B-1, College Road', 'A+', '1974-03-14', '2012-01-10', 'active'),
  ('tch_02', 'TCH-2026-02', 'Farzana Akter Chowdhury', 'Associate Professor', 'Computer Science', 'Data Structures & ICT', 'M.Sc. in CSE (BUET)', '01715-200302', '01915-200302', 'farzana.cse@metropolitancollege.edu', 'House 22, Road 9/A, Dhanmondi', 'O+', '1983-07-22', '2016-06-01', 'active'),
  ('tch_03', 'TCH-2026-03', 'Md. Shafiqul Islam', 'Assistant Professor', 'Science', 'Chemistry (Organic & Inorganic)', 'M.S. in Chemistry', '01819-300403', '01719-300403', 'shafiq.chem@metropolitancollege.edu', 'Flat 4B, Lake Circus, Kalabagan', 'B+', '1986-11-08', '2018-02-15', 'active'),
  ('tch_04', 'TCH-2026-04', 'Nusrat Sultana', 'Senior Lecturer', 'English', 'English Literature & Grammar', 'M.A. in English', '01722-400504', '01622-400504', 'nusrat.eng@metropolitancollege.edu', 'Block D, Lalmatia', 'AB+', '1990-01-19', '2020-09-01', 'active'),
  ('tch_05', 'TCH-2026-05', 'Kamrul Ahsan Bhuiyan', 'Senior Lecturer', 'Business', 'Accounting & Finance', 'MBA (Finance), IBA', '01912-500605', '01712-500605', 'kamrul.bus@metropolitancollege.edu', 'Sector 7, Uttara', 'O-', '1989-09-05', '2021-01-12', 'active'),
  ('tch_06', 'TCH-2026-06', 'Tahmidul Karim', 'Lecturer', 'Mathematics', 'Higher Mathematics & Calculus', 'M.Sc. in Applied Math', '01614-600706', '01714-600706', 'tahmid.math@metropolitancollege.edu', 'Mirpur DOHS, Road 5', 'A-', '1993-04-28', '2023-07-01', 'active')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.fee_invoices (
  id, student_id, class_id, title, category, billing_month,
  total_amount, discount, paid_amount, due_date, created_at, status, late_fine_applied
) VALUES
  ('inv_01', 'stu_01', 'cls_xi_sci', 'Admission & November Tuition', 'Admission', '2026-11', 10700, 500, 10200, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_02', 'stu_02', 'cls_xi_sci', 'November Tuition & Lab Fee', 'Tuition', '2026-11', 3000, 0, 3000, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_03', 'stu_03', 'cls_xi_sci', 'October Tuition & Lab Fee', 'Tuition', '2026-10', 3000, 0, 1500, '2026-10-15', '2026-10-01', 'partial', 0),
  ('inv_04', 'stu_03', 'cls_xi_sci', 'November Tuition Fee', 'Tuition', '2026-11', 2200, 0, 0, '2026-11-15', '2026-11-01', 'due', 0),
  ('inv_05', 'stu_04', 'cls_xi_sci', 'November Tuition & Exam Fee', 'Exam', '2026-11', 3400, 0, 1000, '2026-11-20', '2026-11-02', 'partial', 0),
  ('inv_06', 'stu_05', 'cls_xi_com', 'November Tuition Fee', 'Tuition', '2026-11', 1800, 0, 1800, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_07', 'stu_06', 'cls_xi_com', 'November Tuition & Exam Fee', 'Tuition', '2026-11', 2800, 0, 0, '2026-11-12', '2026-11-01', 'due', 0),
  ('inv_08', 'stu_07', 'cls_xi_com', 'Admission Balance & Nov Tuition', 'Admission', '2026-11', 5300, 300, 3000, '2026-11-18', '2026-11-01', 'partial', 0),
  ('inv_09', 'stu_08', 'cls_xii_sci', 'November Tuition & Lab Fee', 'Tuition', '2026-11', 3300, 0, 3300, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_10', 'stu_09', 'cls_xii_sci', 'October & November Tuition', 'Tuition', '2026-11', 4800, 0, 1800, '2026-10-25', '2026-10-10', 'partial', 0),
  ('inv_11', 'stu_10', 'cls_xii_sci', 'Pre-Test Exam & Nov Tuition', 'Exam', '2026-11', 3900, 0, 3900, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_12', 'stu_11', 'cls_bsc_cse', 'November Semester Tuition & Lab', 'Tuition', '2026-11', 5700, 700, 5000, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_13', 'stu_12', 'cls_bsc_cse', 'November Tuition & Computer Lab', 'Lab', '2026-11', 5700, 0, 2500, '2026-11-15', '2026-11-01', 'partial', 0),
  ('inv_14', 'stu_13', 'cls_bsc_cse', 'November Tuition Fee', 'Tuition', '2026-11', 4200, 0, 0, '2026-11-29', '2026-11-15', 'due', 0),
  ('inv_15', 'stu_14', 'cls_bba_mgt', 'November Tuition & Library Fee', 'Tuition', '2026-11', 4200, 0, 4200, '2026-11-10', '2026-11-01', 'paid', 0),
  ('inv_16', 'stu_15', 'cls_bba_mgt', 'November Tuition & Exam Fee', 'Tuition', '2026-11', 5400, 0, 2000, '2026-11-14', '2026-11-01', 'partial', 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.fee_transactions (
  id, receipt_no, student_id, invoice_id, invoice_title,
  amount_paid, payment_method, paid_at, paid_time, collected_by, remarks
) VALUES
  ('txn_01', 'RCP-2026-0841', 'stu_01', 'inv_01', 'Admission & November Tuition', 10200, 'Bank Transfer', '2026-11-04', '10:15 AM', 'Accounts Desk', 'Merit waiver applied'),
  ('txn_02', 'RCP-2026-0842', 'stu_02', 'inv_02', 'November Tuition & Lab Fee', 3000, 'bKash', '2026-11-06', '11:42 AM', 'Accounts Desk', NULL),
  ('txn_03', 'RCP-2026-0843', 'stu_03', 'inv_03', 'October Tuition & Lab Fee', 1500, 'Cash', '2026-10-14', '01:20 PM', 'Accounts Desk', 'Partial payment'),
  ('txn_04', 'RCP-2026-0844', 'stu_08', 'inv_09', 'November Tuition & Lab Fee', 3300, 'Nagad', '2026-11-08', '09:50 AM', 'Accounts Desk', NULL),
  ('txn_05', 'RCP-2026-0845', 'stu_11', 'inv_12', 'November Semester Tuition & Lab', 5000, 'Card', '2026-11-09', '12:05 PM', 'Accounts Desk', NULL),
  ('txn_06', 'RCP-2026-0846', 'stu_12', 'inv_13', 'November Tuition & Computer Lab', 2500, 'bKash', '2026-11-12', '03:18 PM', 'Accounts Desk', 'First installment'),
  ('txn_07', 'RCP-2026-0847', 'stu_14', 'inv_15', 'November Tuition & Library Fee', 4200, 'Bank Transfer', '2026-11-15', '10:35 AM', 'Accounts Desk', NULL),
  ('txn_08', 'RCP-2026-0848', 'stu_15', 'inv_16', 'November Tuition & Exam Fee', 2000, 'Cash', '2026-11-18', '02:10 PM', 'Accounts Desk', 'Partial payment'),
  ('txn_09', 'RCP-2026-0849', 'stu_10', 'inv_11', 'Pre-Test Exam & Nov Tuition', 3900, 'bKash', '2026-11-22', '11:05 AM', 'Accounts Desk', NULL),
  ('txn_10', 'RCP-2026-0850', 'stu_05', 'inv_06', 'November Tuition Fee', 1800, 'Cash', '2026-11-25', '04:02 PM', 'Accounts Desk', NULL)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.attendance_records (id, date, class_id, section, entries, updated_at) VALUES
  ('2026-11-25_cls_xi_sci_A', '2026-11-25', 'cls_xi_sci', 'A', '{"stu_01":"present","stu_02":"present","stu_03":"absent"}'::jsonb, '2026-11-25T09:15:00Z'),
  ('2026-11-26_cls_xi_sci_A', '2026-11-26', 'cls_xi_sci', 'A', '{"stu_01":"present","stu_02":"present","stu_03":"late"}'::jsonb, '2026-11-26T09:10:00Z'),
  ('2026-11-27_cls_xi_sci_A', '2026-11-27', 'cls_xi_sci', 'A', '{"stu_01":"present","stu_02":"present","stu_03":"present"}'::jsonb, '2026-11-27T09:05:00Z'),
  ('2026-11-27_cls_xi_com_A', '2026-11-27', 'cls_xi_com', 'A', '{"stu_05":"present","stu_06":"absent","stu_07":"present"}'::jsonb, '2026-11-27T09:20:00Z'),
  ('2026-11-27_cls_xii_sci_A', '2026-11-27', 'cls_xii_sci', 'A', '{"stu_08":"present","stu_09":"late"}'::jsonb, '2026-11-27T09:25:00Z'),
  ('2026-11-27_cls_bsc_cse_A', '2026-11-27', 'cls_bsc_cse', 'A', '{"stu_11":"present","stu_12":"present","stu_13":"present"}'::jsonb, '2026-11-27T09:30:00Z'),
  ('2026-11-27_cls_bba_mgt_A', '2026-11-27', 'cls_bba_mgt', 'A', '{"stu_14":"present","stu_15":"absent"}'::jsonb, '2026-11-27T09:35:00Z')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.exams (id, name, academic_year, class_ids, instructions, created_at) VALUES
  (
    'exam_annual_2026',
    'Annual / Year Final Examination 2026',
    '2026-2027',
    ARRAY['cls_xi_sci', 'cls_xi_com'],
    '1. Examinees must bring this Admit Card and College ID Card to every examination. 2. Enter the exam hall 15 minutes before the scheduled time. 3. Mobile phones and smart devices are strictly prohibited inside the exam room.',
    '2026-12-01'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.exam_subjects (id, exam_id, subject_name, subject_code, exam_date, start_time, end_time, full_marks, sort_order) VALUES
  ('sub_bangla', 'exam_annual_2026', 'Bangla 1st Paper', '101', '2026-12-10', '10:00 AM', '01:00 PM', 100, 1),
  ('sub_english', 'exam_annual_2026', 'English 1st Paper', '107', '2026-12-13', '10:00 AM', '01:00 PM', 100, 2),
  ('sub_ict', 'exam_annual_2026', 'Information & Communication Technology (ICT)', '275', '2026-12-16', '10:00 AM', '12:30 PM', 100, 3),
  ('sub_physics_acc', 'exam_annual_2026', 'Physics 1st Paper / Accounting 1st Paper', '174 / 253', '2026-12-19', '10:00 AM', '01:00 PM', 100, 4)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.exam_rooms (id, exam_id, room_no, room_name, capacity, seats_per_bench, sort_order) VALUES
  ('room_101', 'exam_annual_2026', 'Room 101', 'Academic Building · 1st Floor', 30, 2, 1),
  ('room_102', 'exam_annual_2026', 'Room 102', 'Academic Building · 1st Floor', 30, 2, 2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.exam_seat_allocations (id, exam_id, room_id, student_id, seat_no, sort_order) VALUES
  ('room_101_stu_01', 'exam_annual_2026', 'room_101', 'stu_01', '101-01', 1),
  ('room_101_stu_02', 'exam_annual_2026', 'room_101', 'stu_02', '101-02', 2),
  ('room_101_stu_03', 'exam_annual_2026', 'room_101', 'stu_03', '101-03', 3),
  ('room_101_stu_04', 'exam_annual_2026', 'room_101', 'stu_04', '101-04', 4),
  ('room_102_stu_05', 'exam_annual_2026', 'room_102', 'stu_05', '102-01', 1),
  ('room_102_stu_06', 'exam_annual_2026', 'room_102', 'stu_06', '102-02', 2),
  ('room_102_stu_07', 'exam_annual_2026', 'room_102', 'stu_07', '102-03', 3)
ON CONFLICT (id) DO NOTHING;
