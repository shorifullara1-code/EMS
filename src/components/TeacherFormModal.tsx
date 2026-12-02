import { useEffect, useState } from 'react';
import { Camera, Eye, EyeOff, KeyRound, Trash2, UserPlus, X } from 'lucide-react';
import { Teacher } from '../types/college';
import { generateId, resizeImageFile } from '../utils/formatters';

interface TeacherFormModalProps {
  isOpen: boolean;
  editingTeacher: Teacher | null;
  existingTeachers: Teacher[];
  onClose: () => void;
  onSave: (teacher: Teacher, newPassword?: string) => void | Promise<void>;
}

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

export function TeacherFormModal({
  isOpen,
  editingTeacher,
  existingTeachers,
  onClose,
  onSave,
}: TeacherFormModalProps) {
  const [name, setName] = useState('');
  const [teacherCode, setTeacherCode] = useState('');
  const [designation, setDesignation] = useState('Lecturer');
  const [department, setDepartment] = useState('Science');
  const [subject, setSubject] = useState('');
  const [qualification, setQualification] = useState('');
  const [phone, setPhone] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [joiningDate, setJoiningDate] = useState('2026-01-01');
  const [photoUrl, setPhotoUrl] = useState<string | undefined>(undefined);
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg('');
    setLoginPassword('');
    setShowPassword(false);
    if (editingTeacher) {
      setName(editingTeacher.name);
      setTeacherCode(editingTeacher.teacherCode);
      setDesignation(editingTeacher.designation);
      setDepartment(editingTeacher.department);
      setSubject(editingTeacher.subject);
      setQualification(editingTeacher.qualification ?? '');
      setPhone(editingTeacher.phone);
      setEmergencyPhone(editingTeacher.emergencyPhone ?? '');
      setEmail(editingTeacher.email);
      setAddress(editingTeacher.address);
      setBloodGroup(editingTeacher.bloodGroup || 'O+');
      setJoiningDate(editingTeacher.joiningDate || '2026-01-01');
      setPhotoUrl(editingTeacher.photoUrl);
    } else {
      const nextIdx = existingTeachers.length + 1;
      setName('');
      setTeacherCode(`TCH-2026-${String(nextIdx).padStart(2, '0')}`);
      setDesignation('Lecturer');
      setDepartment('Science');
      setSubject('');
      setQualification('');
      setPhone('');
      setEmergencyPhone('');
      setEmail('');
      setAddress('');
      setBloodGroup('O+');
      setJoiningDate('2026-01-01');
      setPhotoUrl(undefined);
    }
  }, [isOpen, editingTeacher, existingTeachers.length]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!name.trim() || !designation.trim() || !department.trim()) {
      setErrorMsg('Please fill in Teacher Name, Designation, and Department.');
      return;
    }

    const trimmedPassword = loginPassword.trim();
    if (trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      setErrorMsg('Teacher login password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          id: editingTeacher?.id ?? generateId('tch'),
          teacherCode:
            teacherCode.trim().toUpperCase() ||
            `TCH-2026-${existingTeachers.length + 1}`,
          name: name.trim(),
          designation: designation.trim(),
          department: department.trim(),
          subject: subject.trim() || department.trim(),
          qualification: qualification.trim() || undefined,
          phone: phone.trim(),
          emergencyPhone: emergencyPhone.trim() || undefined,
          email: email.trim(),
          address: address.trim(),
          bloodGroup,
          joiningDate,
          photoUrl,
          status: editingTeacher?.status ?? 'active',
          hasPassword: editingTeacher?.hasPassword || trimmedPassword.length >= 6,
          passwordUpdatedAt: editingTeacher?.passwordUpdatedAt,
        },
        trimmedPassword.length >= 6 ? trimmedPassword : undefined
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save teacher details.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={editingTeacher ? 'Edit Teacher Profile' : 'Add New Teacher'}
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <UserPlus className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {editingTeacher
                  ? 'Edit Teacher / Faculty Profile'
                  : 'Add Teacher / Faculty Member'}
              </h2>
              <p className="text-xs text-slate-500">
                Manage Faculty ID Card profile and Staff Portal login password
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          {errorMsg && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Teacher Photo Upload */}
          <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex h-20 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white">
              {photoUrl ? (
                <img src={photoUrl} alt="Teacher" className="h-full w-full object-cover" />
              ) : (
                <Camera className="h-6 w-6 text-slate-400" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">Faculty Photo</p>
              <p className="text-xs text-slate-500">
                Portrait photo printed on the front of the Teacher ID card
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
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
                        const dataUrl = await resizeImageFile(file, 260);
                        setPhotoUrl(dataUrl);
                      } catch {
                        setErrorMsg('Could not read the selected photo file.');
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

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Md. Rafiqul Islam"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Staff / Teacher ID *
              </label>
              <input
                type="text"
                required
                value={teacherCode}
                onChange={(e) => setTeacherCode(e.target.value)}
                placeholder="e.g. TCH-2026-07"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Designation *
              </label>
              <input
                type="text"
                required
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Senior Lecturer"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Department *
              </label>
              <input
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Physics"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subject / Specialization
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Higher Mathematics"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Qualification
              </label>
              <input
                type="text"
                value={qualification}
                onChange={(e) => setQualification(e.target.value)}
                placeholder="e.g. M.Sc. in Physics"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Phone Number
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01711-000000"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Emergency Contact
              </label>
              <input
                type="text"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                placeholder="01811-000000"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Official Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="faculty@college.edu"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Blood Group
                </label>
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Joining Date
                </label>
                <input
                  type="date"
                  value={joiningDate}
                  onChange={(e) => setJoiningDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Residential address"
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
              />
            </div>
          </div>

          {/* Admin-Controlled Portal Login Password */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                <p className="text-xs font-bold text-slate-900">
                  Teacher Portal Login Password (Set by Admin)
                </p>
              </div>
              {editingTeacher?.hasPassword && (
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  Password Configured
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600">
              {editingTeacher?.hasPassword
                ? 'Leave blank to keep the current password, or enter a new password (min 6 chars) to reset it.'
                : 'Assign a password (min 6 chars) so this teacher can sign in with their Staff ID.'}
            </p>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder={
                  editingTeacher?.hasPassword
                    ? 'Enter new password to reset (optional)'
                    : 'Set login password (min 6 characters)'
                }
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-10 pl-3 text-sm text-slate-900"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:bg-slate-400"
            >
              {saving
                ? 'Saving...'
                : editingTeacher
                ? 'Save Changes'
                : 'Add Teacher'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
