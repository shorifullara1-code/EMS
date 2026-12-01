import { useEffect, useMemo, useState } from 'react';
import { Camera, Trash2, UserPlus, X } from 'lucide-react';
import { AdmitStudentPayload } from '../hooks/useCollegeStore';
import { CollegeClass, PaymentMethod, Student } from '../types/college';
import { formatMoney, resizeImageFile } from '../utils/formatters';

interface AdmissionModalProps {
  isOpen: boolean;
  classes: CollegeClass[];
  existingStudents: Student[];
  currencySymbol: string;
  defaultSession: string;
  editingStudent?: Student | null;
  onClose: () => void;
  onAdmit: (payload: AdmitStudentPayload) => void;
  onUpdate: (studentId: string, patch: Partial<Student>) => void;
}

export function AdmissionModal({
  isOpen,
  classes,
  existingStudents,
  currencySymbol,
  defaultSession,
  editingStudent,
  onClose,
  onAdmit,
  onUpdate,
}: AdmissionModalProps) {
  const defaultClass = classes[0];

  const getSuggestedRoll = (clsId: string) => {
    const classStudents = existingStudents.filter((s) => s.classId === clsId);
    if (classStudents.length === 0) {
      const idx = classes.findIndex((c) => c.id === clsId);
      return (idx + 1) * 100 + 1;
    }
    return Math.max(...classStudents.map((s) => s.rollNo)) + 1;
  };

  const [name, setName] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [motherName, setMotherName] = useState('');
  const [phone, setPhone] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('2009-05-15');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [classId, setClassId] = useState(defaultClass?.id ?? '');
  const [section, setSection] = useState(defaultClass?.sections[0] ?? 'A');
  const [rollNo, setRollNo] = useState(101);
  const [session, setSession] = useState(defaultSession);
  const [admissionDate, setAdmissionDate] = useState('2026-11-28');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [notes, setNotes] = useState('');

  // Fee options on new admission
  const [includeAdmissionFee, setIncludeAdmissionFee] = useState(true);
  const [includeFirstMonthTuition, setIncludeFirstMonthTuition] = useState(true);
  const [includeLabFee, setIncludeLabFee] = useState(true);
  const [discount, setDiscount] = useState(0);
  const [initialPaidAmount, setInitialPaidAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [dueDate, setDueDate] = useState('2026-12-10');
  const [errorMsg, setErrorMsg] = useState('');

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === classId) ?? classes[0],
    [classes, classId]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    if (editingStudent) {
      setName(editingStudent.name);
      setFatherName(editingStudent.fatherName);
      setMotherName(editingStudent.motherName);
      setPhone(editingStudent.phone);
      setGuardianPhone(editingStudent.guardianPhone);
      setEmail(editingStudent.email);
      setAddress(editingStudent.address);
      setDateOfBirth(editingStudent.dateOfBirth);
      setGender(editingStudent.gender);
      setBloodGroup(editingStudent.bloodGroup);
      setClassId(editingStudent.classId);
      setSection(editingStudent.section);
      setRollNo(editingStudent.rollNo);
      setSession(editingStudent.session);
      setAdmissionDate(editingStudent.admissionDate);
      setPhotoUrl(editingStudent.photoUrl);
      setNotes(editingStudent.notes ?? '');
    } else {
      const firstCls = classes[0];
      const clsId = firstCls?.id ?? '';
      setName('');
      setFatherName('');
      setMotherName('');
      setPhone('');
      setGuardianPhone('');
      setEmail('');
      setAddress('');
      setDateOfBirth('2009-05-15');
      setGender('Male');
      setBloodGroup('O+');
      setClassId(clsId);
      setSection(firstCls?.sections[0] ?? 'A');
      setRollNo(getSuggestedRoll(clsId));
      setSession(defaultSession);
      setAdmissionDate('2026-11-28');
      setPhotoUrl(undefined);
      setNotes('');
      setIncludeAdmissionFee(true);
      setIncludeFirstMonthTuition(true);
      setIncludeLabFee(true);
      setDiscount(0);
      setPaymentMethod('Cash');
      setDueDate('2026-12-10');
      if (firstCls) {
        const total = firstCls.admissionFee + firstCls.monthlyTuition + firstCls.labFee;
        setInitialPaidAmount(total);
      } else {
        setInitialPaidAmount(0);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingStudent]);

  const grossFee = useMemo(() => {
    if (!selectedClass) return 0;
    let sum = 0;
    if (includeAdmissionFee) sum += selectedClass.admissionFee;
    if (includeFirstMonthTuition) sum += selectedClass.monthlyTuition;
    if (includeLabFee) sum += selectedClass.labFee;
    return sum;
  }, [selectedClass, includeAdmissionFee, includeFirstMonthTuition, includeLabFee]);

  const netFee = Math.max(0, grossFee - Math.max(0, discount));
  const projectedDue = Math.max(0, netFee - Math.max(0, initialPaidAmount));

  const handleClassChange = (newClassId: string) => {
    setClassId(newClassId);
    const cls = classes.find((c) => c.id === newClassId);
    if (cls) {
      setSection(cls.sections[0] ?? 'A');
      if (!editingStudent) {
        setRollNo(getSuggestedRoll(newClassId));
        const total =
          (includeAdmissionFee ? cls.admissionFee : 0) +
          (includeFirstMonthTuition ? cls.monthlyTuition : 0) +
          (includeLabFee ? cls.labFee : 0);
        setInitialPaidAmount(Math.max(0, total - discount));
      }
    }
  };

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !classId) {
      setErrorMsg('Please fill in Student Name, Phone Number, and Class.');
      return;
    }

    if (editingStudent) {
      onUpdate(editingStudent.id, {
        name: name.trim(),
        fatherName: fatherName.trim(),
        motherName: motherName.trim(),
        phone: phone.trim(),
        guardianPhone: guardianPhone.trim(),
        email: email.trim(),
        address: address.trim(),
        dateOfBirth,
        gender,
        bloodGroup,
        classId,
        section,
        rollNo: Number(rollNo),
        session,
        admissionDate,
        photoUrl,
        notes: notes.trim(),
      });
      onClose();
      return;
    }

    onAdmit({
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
      classId,
      section,
      rollNo: Number(rollNo),
      session,
      admissionDate,
      photoUrl,
      notes,
      includeAdmissionFee,
      includeFirstMonthTuition,
      includeLabFee,
      discount: Number(discount) || 0,
      initialPaidAmount: Number(initialPaidAmount) || 0,
      paymentMethod,
      dueDate,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editingStudent ? 'Edit Student Record' : 'New Student Admission'}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <UserPlus className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {editingStudent ? 'Update Student Information' : 'New Student Admission'}
              </h2>
              <p className="text-xs text-slate-500">
                {editingStudent
                  ? `Editing Roll ${editingStudent.rollNo} · ${editingStudent.studentCode}`
                  : 'Enroll a student into a class register and generate admission billing'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-6">
          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Section 1: Student Personal Details */}
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              01. Student Photo &amp; Guardian Details
            </h3>

            {/* Student Photo Upload */}
            <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt="Student preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Camera className="h-6 w-6 text-slate-400" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-800">Student Passport Photo</p>
                <p className="text-[11px] text-slate-500">
                  Printed on official Fee Receipts &amp; Student Admission Card
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50">
                    <Camera className="h-3.5 w-3.5" />
                    {photoUrl ? 'Change Photo' : 'Upload Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const dataUrl = await resizeImageFile(file, 260, false);
                          setPhotoUrl(dataUrl);
                        } catch {
                          setErrorMsg('Could not read the selected image file.');
                        }
                      }}
                    />
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl(undefined)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-1">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Student Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Arafat Hossain"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Father&apos;s Name
                </label>
                <input
                  type="text"
                  value={fatherName}
                  onChange={(e) => setFatherName(e.target.value)}
                  placeholder="Father's full name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Mother&apos;s Name
                </label>
                <input
                  type="text"
                  value={motherName}
                  onChange={(e) => setMotherName(e.target.value)}
                  placeholder="Mother's full name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Student Phone *
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XX-XXXXXX"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Guardian Phone
                </label>
                <input
                  type="tel"
                  value={guardianPhone}
                  onChange={(e) => setGuardianPhone(e.target.value)}
                  placeholder="018XX-XXXXXX"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Blood Group</label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Present Address
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, Area, City"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-5">
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              02. Class & Register Placement
            </h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Class / Program *
                </label>
                <select
                  value={classId}
                  onChange={(e) => handleClassChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.department})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Section</label>
                <select
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  {(selectedClass?.sections ?? ['A']).map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Roll No *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={rollNo}
                  onChange={(e) => setRollNo(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Session</label>
                <input
                  type="text"
                  value={session}
                  onChange={(e) => setSession(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Admission Date
                </label>
                <input
                  type="date"
                  value={admissionDate}
                  onChange={(e) => setAdmissionDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@college.edu"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Admission Fee & Initial Payment (only for new admission) */}
          {!editingStudent && selectedClass && (
            <div className="border-t border-slate-200 pt-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  03. Admission Fee Billing & Initial Collection
                </h3>
                <span className="text-xs text-slate-500">
                  Any unpaid balance is automatically tracked in Due Tracker
                </span>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-4">
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={includeAdmissionFee}
                      onChange={(e) => setIncludeAdmissionFee(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      Admission Fee ({formatMoney(selectedClass.admissionFee, currencySymbol)})
                    </span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={includeFirstMonthTuition}
                      onChange={(e) => setIncludeFirstMonthTuition(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>
                      1st Month Tuition ({formatMoney(selectedClass.monthlyTuition, currencySymbol)})
                    </span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={includeLabFee}
                      onChange={(e) => setIncludeLabFee(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Lab Fee ({formatMoney(selectedClass.labFee, currencySymbol)})</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Scholarship / Waiver
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={grossFee}
                      value={discount}
                      onChange={(e) => setDiscount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Paid Now ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={netFee}
                      value={initialPaidAmount}
                      onChange={(e) => setInitialPaidAmount(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm font-semibold text-emerald-700 tabular-nums focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Payment Method
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="Cash">Cash</option>
                      <option value="bKash">bKash</option>
                      <option value="Nagad">Nagad</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                      <option value="Card">Card</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Due Date (If Partial)
                    </label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-3 text-sm">
                  <div className="flex items-center gap-4 text-slate-600">
                    <span>
                      Gross:{' '}
                      <strong className="font-mono text-slate-900 tabular-nums">
                        {formatMoney(grossFee, currencySymbol)}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Net Payable:{' '}
                      <strong className="font-mono text-slate-900 tabular-nums">
                        {formatMoney(netFee, currencySymbol)}
                      </strong>
                    </span>
                  </div>
                  <div>
                    Remaining Due:{' '}
                    <strong
                      className={`font-mono tabular-nums ${
                        projectedDue > 0 ? 'text-rose-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatMoney(projectedDue, currencySymbol)}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
            >
              {editingStudent ? 'Save Changes' : 'Confirm Admission'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
