import { useRef, useState } from 'react';
import { Database, Download, ShieldCheck, Upload, AlertCircle, CheckCircle2 } from 'lucide-react';
import { CollegeState } from '../types/college';

interface BackupManagementViewProps {
  state: CollegeState;
  onRestoreState: (newState: CollegeState) => void;
}

export function BackupManagementView({ state, onRestoreState }: BackupManagementViewProps) {
  const [toastMessage, setToastMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadBackup = () => {
    try {
      const dataStr = JSON.stringify(state, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStr = new Date().toISOString().slice(0, 10);
      const link = document.createElement('a');
      link.href = url;
      link.download = `CampusLedger_Full_Backup_${dateStr}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setToastMessage('System backup downloaded successfully!');
      setTimeout(() => setToastMessage(''), 4000);
    } catch {
      setErrorMsg('Failed to generate backup file.');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || typeof parsed !== 'object' || !parsed.settings || !Array.isArray(parsed.classes)) {
          throw new Error('Invalid backup file structure.');
        }
        onRestoreState(parsed as CollegeState);
        setToastMessage('System restored successfully from backup!');
        setErrorMsg('');
        setTimeout(() => setToastMessage(''), 4000);
      } catch (err) {
        setErrorMsg((err as Error).message || 'Invalid JSON backup file.');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const totalClasses = state.classes.length;
  const totalStudents = state.students.length;
  const totalTeachers = state.teachers.length;
  const totalTransactions = state.transactions.length;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
            <Database className="h-6 w-6" />
          </span>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              System Backup &amp; Recovery
            </h1>
            <p className="text-xs text-slate-500">
              Download complete daily backups of all classes, students, teachers, fee records, and settings
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4" />
          Download Full Backup (.JSON)
        </button>
      </div>

      {toastMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
        {/* Export Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Download className="h-4 w-4 text-indigo-600" />
            <span>Daily Backup Snapshot</span>
          </div>
          <p className="text-xs text-slate-500">
            Generate an instant backup containing all records currently stored in the system. Recommended to download daily.
          </p>
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-2 text-xs text-slate-600 font-mono">
            <div className="flex justify-between">
              <span>Total Classes:</span>
              <span className="font-bold text-slate-900">{totalClasses}</span>
            </div>
            <div className="flex justify-between">
              <span>Enrolled Students:</span>
              <span className="font-bold text-slate-900">{totalStudents}</span>
            </div>
            <div className="flex justify-between">
              <span>Faculty Members:</span>
              <span className="font-bold text-slate-900">{totalTeachers}</span>
            </div>
            <div className="flex justify-between">
              <span>Fee Transactions:</span>
              <span className="font-bold text-slate-900">{totalTransactions}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-slate-500" />
            Save Backup File
          </button>
        </div>

        {/* Restore Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Upload className="h-4 w-4 text-indigo-600" />
            <span>Restore from Backup</span>
          </div>
          <p className="text-xs text-slate-500">
            Upload a previously downloaded JSON backup file to restore your entire college database state.
          </p>
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center space-y-3">
            <ShieldCheck className="mx-auto h-8 w-8 text-indigo-500" />
            <div className="text-xs text-slate-600">
              Select your backup JSON file to safely restore database records.
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              onChange={handleFileUpload}
              className="hidden"
              id="restore-backup-file"
            />
            <label
              htmlFor="restore-backup-file"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Upload className="h-3.5 w-3.5" />
              Choose Backup File
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
