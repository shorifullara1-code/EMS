import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Camera,
  CameraOff,
  Check,
  CheckCheck,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Database,
  History,
  ListChecks,
  Loader2,
  MessageSquareText,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  Student,
} from '../types/college';
import { formatCutoffTime12h, isAfterCutoffTime } from '../utils/smsService';

interface FaceAttendanceViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  attendance: AttendanceRecord[];
  settings: CollegeSettings;
  isAdmin: boolean;
  isActive?: boolean;
  onEnrollStudentFace: (
    studentId: string,
    faceDescriptor: number[] | null
  ) => Promise<{
    ok: boolean;
    syncedToSupabase?: boolean;
    error?: string;
    missingFaceColumns?: boolean;
  }>;
  onMarkFaceAttendanceFast: (
    date: string,
    classId: string,
    section: string,
    studentId: string,
    status: AttendanceStatus
  ) => Promise<{
    ok: boolean;
    syncedToSupabase?: boolean;
    error?: string;
    appliedStatus?: AttendanceStatus;
  }>;
  onMarkBulkAttendance?: (
    date: string,
    classId: string,
    section: string,
    studentIds: string[],
    status: AttendanceStatus
  ) => void;
  onViewStudent?: (student: Student) => void;
  autoLateSmsEnabled?: boolean;
  autoAbsentSmsEnabled?: boolean;
  lateEntryCutoffTime?: string;
  onToggleAutoLateSms?: () => void;
  onToggleAutoAbsentSms?: () => void;
}

interface EnrolledFaceEntry {
  student: Student;
  descriptor: Float32Array;
}

interface RecentFaceScanLog {
  id: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  classLabel: string;
  section: string;
  rollNo: number;
  photoUrl?: string;
  status: AttendanceStatus;
  confidence: number;
  timeLabel: string;
  alreadyMarked: boolean;
  syncedToSupabase?: boolean;
}

const FACE_MODEL_URI = '/models/face-api';
const MATCH_THRESHOLD = 0.5;
const SCAN_COOLDOWN_MS = 9000;

const FACE_SQL_MIGRATION = `ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS face_descriptor JSONB,
  ADD COLUMN IF NOT EXISTS face_enrolled_at TEXT;`;

let sharedModelLoadPromise: Promise<void> | null = null;
let sharedModelsReady = false;

function ensureFaceModelsLoaded(): Promise<void> {
  if (sharedModelsReady) return Promise.resolve();
  if (!sharedModelLoadPromise) {
    sharedModelLoadPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(FACE_MODEL_URI),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_MODEL_URI),
      faceapi.nets.faceRecognitionNet.loadFromUri(FACE_MODEL_URI),
    ])
      .then(() => {
        sharedModelsReady = true;
      })
      .catch((err) => {
        sharedModelLoadPromise = null;
        throw err;
      });
  }
  return sharedModelLoadPromise;
}

function euclideanDistance(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function findBestStudentMatch(
  probe: Float32Array,
  enrolledList: EnrolledFaceEntry[]
): { entry: EnrolledFaceEntry; distance: number; confidence: number } | null {
  if (enrolledList.length === 0) return null;
  let bestEntry: EnrolledFaceEntry | null = null;
  let bestDist = Infinity;
  let secondBestDist = Infinity;

  for (let i = 0; i < enrolledList.length; i += 1) {
    const entry = enrolledList[i];
    const dist = euclideanDistance(probe, entry.descriptor);
    if (dist < bestDist) {
      secondBestDist = bestDist;
      bestDist = dist;
      bestEntry = entry;
    } else if (dist < secondBestDist) {
      secondBestDist = dist;
    }
  }

  if (!bestEntry || bestDist > MATCH_THRESHOLD) {
    return null;
  }

  if (
    enrolledList.length >= 2 &&
    bestDist > 0.45 &&
    secondBestDist - bestDist < 0.035
  ) {
    return null;
  }

  const confidence = Math.max(
    55,
    Math.min(99, Math.round((1 - bestDist / 0.85) * 100))
  );

  return { entry: bestEntry, distance: bestDist, confidence };
}

function playVerificationChime(audioCtxRef: { current: AudioContext | null }) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(1046.5, now + 0.11);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  } catch {
    // Audio playback optional
  }
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayDateString(): string {
  const now = new Date();
  now.setDate(now.getDate() - 1);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image for face detection.'));
    img.src = src;
  });
}

export function FaceAttendanceView({
  students,
  classes,
  classMap,
  attendance,
  isAdmin,
  isActive = true,
  onEnrollStudentFace,
  onMarkFaceAttendanceFast,
  onMarkBulkAttendance,
  onViewStudent,
  autoLateSmsEnabled = true,
  autoAbsentSmsEnabled = true,
  lateEntryCutoffTime = '',
  onToggleAutoLateSms,
  onToggleAutoAbsentSms,
}: FaceAttendanceViewProps) {
  const [activeMode, setActiveMode] = useState<'scanner' | 'manual' | 'records' | 'enroll'>(
    'scanner'
  );

  // Shared Model Load State
  const [modelsReady, setModelsReady] = useState(sharedModelsReady);
  const [modelsLoading, setModelsLoading] = useState(!sharedModelsReady);
  const [modelError, setModelError] = useState<string | null>(null);

  // Kiosk Scanner & Manual Attendance State
  const [scanDate, setScanDate] = useState<string>(getTodayDateString);
  const [scanStatusMode, setScanStatusMode] = useState<'present' | 'late'>('present');
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [manualSectionFilter, setManualSectionFilter] = useState<string>('all');
  const [manualStatusFilter, setManualStatusFilter] = useState<
    'all' | AttendanceStatus | 'unmarked'
  >('all');
  const [manualSearch, setManualSearch] = useState<string>('');
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [mirrorPreview, setMirrorPreview] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [recentScans, setRecentScans] = useState<RecentFaceScanLog[]>([]);
  const [lastVerifiedCard, setLastVerifiedCard] = useState<RecentFaceScanLog | null>(null);
  const [scannerLiveNote, setScannerLiveNote] = useState<string>(
    'Start camera for instant walk-through face attendance.'
  );
  const [scanFpsMs, setScanFpsMs] = useState<number | null>(null);
  const [nowClockTick, setNowClockTick] = useState<number>(() => Date.now());

  // Attendance Records & History State
  const [recordsDate, setRecordsDate] = useState<string>(getTodayDateString);
  const [recordsClassId, setRecordsClassId] = useState<string>('all');
  const [recordsSection, setRecordsSection] = useState<string>('all');
  const [recordsStatusFilter, setRecordsStatusFilter] = useState<
    'all' | AttendanceStatus | 'unmarked'
  >('all');
  const [recordsSearch, setRecordsSearch] = useState<string>('');
  const [historyStudentId, setHistoryStudentId] = useState<string | null>(null);

  // Enrollment (Admin) State
  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollClassFilter, setEnrollClassFilter] = useState('all');
  const [enrollStatusFilter, setEnrollStatusFilter] = useState<'all' | 'enrolled' | 'pending'>(
    'all'
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [enrollCameraActive, setEnrollCameraActive] = useState(false);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollFeedback, setEnrollFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
    missingFaceColumns?: boolean;
  } | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  // DOM & Runtime Refs
  const scannerVideoRef = useRef<HTMLVideoElement | null>(null);
  const scannerOverlayRef = useRef<HTMLCanvasElement | null>(null);
  const scannerStreamRef = useRef<MediaStream | null>(null);
  const enrollVideoRef = useRef<HTMLVideoElement | null>(null);
  const enrollStreamRef = useRef<MediaStream | null>(null);
  const enrollFileInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Fast Scanner Mutable Refs
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const inFlightMarkSetRef = useRef<Set<string>>(new Set());

  const activeStudents = useMemo(
    () => students.filter((s) => s.status === 'active'),
    [students]
  );

  const allEnrolledEntries = useMemo<EnrolledFaceEntry[]>(() => {
    const list: EnrolledFaceEntry[] = [];
    for (const s of activeStudents) {
      if (Array.isArray(s.faceDescriptor) && s.faceDescriptor.length === 128) {
        list.push({
          student: s,
          descriptor: new Float32Array(s.faceDescriptor),
        });
      }
    }
    return list;
  }, [activeStudents]);

  const scannerEnrolledEntries = useMemo(() => {
    if (filterClassId === 'all') return allEnrolledEntries;
    return allEnrolledEntries.filter((e) => e.student.classId === filterClassId);
  }, [allEnrolledEntries, filterClassId]);

  const enrolledEntriesRef = useRef(scannerEnrolledEntries);
  enrolledEntriesRef.current = scannerEnrolledEntries;

  // Today's marked attendance lookup for live scanner deduplication
  const todayMarkedMap = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    for (const rec of attendance) {
      if (rec.date !== scanDate) continue;
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        map.set(stuId, st);
      }
    }
    return map;
  }, [attendance, scanDate]);

  const todayMarkedRef = useRef(todayMarkedMap);
  todayMarkedRef.current = todayMarkedMap;

  const scanDateRef = useRef(scanDate);
  scanDateRef.current = scanDate;
  const scanStatusModeRef = useRef(scanStatusMode);
  scanStatusModeRef.current = scanStatusMode;
  const lateEntryCutoffTimeRef = useRef(lateEntryCutoffTime);
  lateEntryCutoffTimeRef.current = lateEntryCutoffTime;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  useEffect(() => {
    if (!isActive || !lateEntryCutoffTime) return;
    const id = window.setInterval(() => setNowClockTick(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, [isActive, lateEntryCutoffTime]);

  const formattedCutoff = useMemo(
    () => formatCutoffTime12h(lateEntryCutoffTime),
    [lateEntryCutoffTime]
  );

  const isPastCutoffNow = useMemo(() => {
    if (!lateEntryCutoffTime) return false;
    return isAfterCutoffTime(lateEntryCutoffTime, scanDate, new Date(nowClockTick));
  }, [lateEntryCutoffTime, scanDate, nowClockTick]);

  // Load face recognition models once
  useEffect(() => {
    let active = true;
    if (sharedModelsReady) {
      setModelsReady(true);
      setModelsLoading(false);
      return;
    }
    setModelsLoading(true);
    setModelError(null);
    ensureFaceModelsLoaded()
      .then(() => {
        if (!active) return;
        setModelsReady(true);
        setModelsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setModelsLoading(false);
        setModelError(
          err instanceof Error
            ? `Failed to load face recognition models: ${err.message}`
            : 'Failed to load face recognition models.'
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const stopScannerCamera = useCallback(() => {
    if (scannerStreamRef.current) {
      scannerStreamRef.current.getTracks().forEach((t) => t.stop());
      scannerStreamRef.current = null;
    }
    if (scannerVideoRef.current) {
      scannerVideoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const stopEnrollCamera = useCallback(() => {
    if (enrollStreamRef.current) {
      enrollStreamRef.current.getTracks().forEach((t) => t.stop());
      enrollStreamRef.current = null;
    }
    if (enrollVideoRef.current) {
      enrollVideoRef.current.srcObject = null;
    }
    setEnrollCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopScannerCamera();
      stopEnrollCamera();
    };
  }, [stopScannerCamera, stopEnrollCamera]);

  useEffect(() => {
    if (!isActive) {
      stopScannerCamera();
      stopEnrollCamera();
      return;
    }
    if (activeMode !== 'scanner') {
      stopScannerCamera();
    }
    if (activeMode !== 'enroll') {
      stopEnrollCamera();
    }
  }, [isActive, activeMode, stopEnrollCamera, stopScannerCamera]);

  const startScannerCamera = useCallback(
    async (modeOverride?: 'user' | 'environment') => {
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not supported in this browser or requires HTTPS.');
        return;
      }
      stopScannerCamera();
      const targetFacing = modeOverride ?? facingMode;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: targetFacing,
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        scannerStreamRef.current = stream;
        if (scannerVideoRef.current) {
          scannerVideoRef.current.srcObject = stream;
          await scannerVideoRef.current.play().catch(() => undefined);
        }
        setCameraActive(true);
        setScannerLiveNote('Live recognition active — students can walk straight through.');
      } catch (err) {
        setCameraError(
          err instanceof Error
            ? `Unable to access camera: ${err.message}`
            : 'Camera permission denied or camera unavailable.'
        );
      }
    },
    [facingMode, stopScannerCamera]
  );

  const startEnrollCamera = useCallback(async () => {
    setEnrollFeedback(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setEnrollFeedback({
        type: 'error',
        text: 'Camera access requires HTTPS or a supported browser.',
      });
      return;
    }
    stopEnrollCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      enrollStreamRef.current = stream;
      if (enrollVideoRef.current) {
        enrollVideoRef.current.srcObject = stream;
        await enrollVideoRef.current.play().catch(() => undefined);
      }
      setEnrollCameraActive(true);
    } catch (err) {
      setEnrollFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? `Camera error: ${err.message}`
            : 'Could not open webcam for face capture.',
      });
    }
  }, [stopEnrollCamera]);

  // High-Speed Continuous Recognition Loop for Kiosk Scanner
  useEffect(() => {
    if (!cameraActive || !modelsReady || activeMode !== 'scanner') {
      const overlay = scannerOverlayRef.current;
      if (overlay) {
        const ctx = overlay.getContext('2d');
        ctx?.clearRect(0, 0, overlay.width, overlay.height);
      }
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    const detectorOptions = new faceapi.TinyFaceDetectorOptions({
      inputSize: 288,
      scoreThreshold: 0.48,
    });

    const runDetectionCycle = async () => {
      if (cancelled) return;
      const video = scannerVideoRef.current;
      const overlay = scannerOverlayRef.current;

      if (!video || video.readyState < 2 || video.videoWidth === 0) {
        timerId = window.setTimeout(runDetectionCycle, 180);
        return;
      }

      const cycleStart = performance.now();

      try {
        const detections = await faceapi
          .detectAllFaces(video, detectorOptions)
          .withFaceLandmarks(true)
          .withFaceDescriptors();

        if (cancelled) return;

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (overlay) {
          if (overlay.width !== vw || overlay.height !== vh) {
            overlay.width = vw;
            overlay.height = vh;
          }
          const ctx = overlay.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, vw, vh);
            const entries = enrolledEntriesRef.current;
            const nowMs = Date.now();
            const currentDate = scanDateRef.current;
            const currentStatusMode = scanStatusModeRef.current;

            if (detections.length === 0) {
              setScannerLiveNote(
                entries.length === 0
                  ? 'No students enrolled with Face ID yet. Open "Assign Student Face" first.'
                  : 'Ready — waiting for next student face...'
              );
            }

            for (const det of detections) {
              const box = det.detection.box;
              const match = findBestStudentMatch(det.descriptor, entries);

              const strokeColor = match ? '#10b981' : '#f59e0b';
              ctx.lineWidth = 3;
              ctx.strokeStyle = strokeColor;
              ctx.strokeRect(box.x, box.y, box.width, box.height);

              const labelText = match
                ? `${match.entry.student.name} (${match.confidence}%)`
                : 'Unrecognized Face';

              ctx.font = 'bold 14px Inter, system-ui, sans-serif';
              const textWidth = ctx.measureText(labelText).width;
              const pillW = textWidth + 16;
              const pillH = 24;
              const pillX = Math.max(4, Math.min(vw - pillW - 4, box.x));
              const pillY = box.y > 30 ? box.y - 28 : box.y + box.height + 6;

              ctx.fillStyle = match
                ? 'rgba(16, 185, 129, 0.92)'
                : 'rgba(245, 158, 11, 0.92)';
              ctx.fillRect(pillX, pillY, pillW, pillH);

              ctx.save();
              if (mirrorPreview) {
                ctx.translate(pillX + pillW / 2, pillY + 16);
                ctx.scale(-1, 1);
                ctx.fillStyle = '#ffffff';
                ctx.textAlign = 'center';
                ctx.fillText(labelText, 0, 0);
              } else {
                ctx.fillStyle = '#ffffff';
                ctx.fillText(labelText, pillX + 8, pillY + 16);
              }
              ctx.restore();

              if (match) {
                const stu = match.entry.student;
                const lastCooldown = cooldownMapRef.current.get(stu.id) ?? 0;
                const activeCutoff = lateEntryCutoffTimeRef.current;
                const autoLateByCutoff =
                  currentStatusMode === 'present' &&
                  isAfterCutoffTime(activeCutoff, currentDate);
                const effectiveScanStatus: AttendanceStatus = autoLateByCutoff
                  ? 'late'
                  : currentStatusMode;
                const cutoffLabel = autoLateByCutoff
                  ? formatCutoffTime12h(activeCutoff)
                  : '';
                const existingStatusToday = todayMarkedRef.current.get(stu.id);
                const alreadyMarkedSame = existingStatusToday === effectiveScanStatus;

                if (
                  nowMs - lastCooldown > SCAN_COOLDOWN_MS &&
                  !inFlightMarkSetRef.current.has(stu.id)
                ) {
                  cooldownMapRef.current.set(stu.id, nowMs);
                  if (soundEnabledRef.current) {
                    playVerificationChime(audioCtxRef);
                  }

                  const clsName =
                    classMap.get(stu.classId)?.code ||
                    classMap.get(stu.classId)?.name ||
                    'Class';
                  const timeLabel = new Date().toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  const logEntry: RecentFaceScanLog = {
                    id: `${stu.id}_${nowMs}`,
                    studentId: stu.id,
                    studentCode: stu.studentCode,
                    studentName: stu.name,
                    classLabel: clsName,
                    section: stu.section,
                    rollNo: stu.rollNo,
                    photoUrl: stu.photoUrl,
                    status: effectiveScanStatus,
                    confidence: match.confidence,
                    timeLabel,
                    alreadyMarked: alreadyMarkedSame,
                  };

                  setLastVerifiedCard(logEntry);
                  setRecentScans((prev) =>
                    [logEntry, ...prev.filter((r) => r.studentId !== stu.id)].slice(0, 25)
                  );
                  setScannerLiveNote(
                    alreadyMarkedSame
                      ? `${stu.name} (${stu.studentCode}) already marked ${effectiveScanStatus.toUpperCase()} today.`
                      : autoLateByCutoff
                      ? `Verified ${stu.name} (${stu.studentCode}) — Auto-marked LATE (after ${cutoffLabel})!`
                      : `Verified ${stu.name} (${stu.studentCode}) — Marked ${effectiveScanStatus.toUpperCase()}!`
                  );

                  if (!alreadyMarkedSame) {
                    inFlightMarkSetRef.current.add(stu.id);
                    void onMarkFaceAttendanceFast(
                      currentDate,
                      stu.classId,
                      stu.section,
                      stu.id,
                      effectiveScanStatus
                    ).then((res) => {
                      inFlightMarkSetRef.current.delete(stu.id);
                      const finalStatus = res.appliedStatus ?? effectiveScanStatus;
                      setRecentScans((prev) =>
                        prev.map((item) =>
                          item.id === logEntry.id
                            ? {
                                ...item,
                                status: finalStatus,
                                syncedToSupabase: Boolean(res.syncedToSupabase),
                              }
                            : item
                        )
                      );
                      setLastVerifiedCard((curr) =>
                        curr && curr.id === logEntry.id
                          ? {
                              ...curr,
                              status: finalStatus,
                              syncedToSupabase: Boolean(res.syncedToSupabase),
                            }
                          : curr
                      );
                    });
                  }
                }
              }
            }
          }
        }
      } catch {
        // Ignore transient frame errors
      }

      const elapsed = Math.round(performance.now() - cycleStart);
      setScanFpsMs(elapsed);

      if (!cancelled) {
        timerId = window.setTimeout(runDetectionCycle, 120);
      }
    };

    timerId = window.setTimeout(runDetectionCycle, 150);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    cameraActive,
    modelsReady,
    activeMode,
    mirrorPreview,
    classMap,
    onMarkFaceAttendanceFast,
  ]);

  // =========================================================================
  // ATTENDANCE RECORDS & HISTORY COMPUTATIONS
  // =========================================================================
  const recordsSectionOptions = useMemo(() => {
    if (recordsClassId === 'all') {
      const set = new Set<string>();
      classes.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
      return Array.from(set).sort();
    }
    return classMap.get(recordsClassId)?.sections ?? ['A'];
  }, [recordsClassId, classes, classMap]);

  // Map of studentId -> AttendanceStatus + updatedAt for the selected recordsDate
  const selectedDateStatusMap = useMemo(() => {
    const map = new Map<string, { status: AttendanceStatus; updatedAt: string }>();
    for (const rec of attendance) {
      if (rec.date !== recordsDate) continue;
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        map.set(stuId, { status: st, updatedAt: rec.updatedAt });
      }
    }
    return map;
  }, [attendance, recordsDate]);

  // Date-by-date summary across ALL recorded dates (newest first)
  const recordedDateSummaries = useMemo(() => {
    const activeSet = new Set(activeStudents.map((s) => s.id));
    const dateMap = new Map<
      string,
      {
        date: string;
        studentStatuses: Map<string, AttendanceStatus>;
        classIds: Set<string>;
      }
    >();

    for (const rec of attendance) {
      let bucket = dateMap.get(rec.date);
      if (!bucket) {
        bucket = {
          date: rec.date,
          studentStatuses: new Map<string, AttendanceStatus>(),
          classIds: new Set<string>(),
        };
        dateMap.set(rec.date, bucket);
      }
      bucket.classIds.add(rec.classId);
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        if (activeSet.has(stuId)) {
          bucket.studentStatuses.set(stuId, st);
        }
      }
    }

    return Array.from(dateMap.values())
      .map((item) => {
        let present = 0;
        let late = 0;
        let absent = 0;
        for (const st of item.studentStatuses.values()) {
          if (st === 'present') present += 1;
          else if (st === 'late') late += 1;
          else if (st === 'absent') absent += 1;
        }
        return {
          date: item.date,
          present,
          late,
          absent,
          totalMarked: present + late + absent,
          classCount: item.classIds.size,
        };
      })
      .filter((d) => d.totalMarked > 0)
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendance, activeStudents]);

  // Class-wise breakdown for selected recordsDate
  const classBreakdownForDate = useMemo(() => {
    return classes.map((cls) => {
      const classStudents = activeStudents.filter((s) => s.classId === cls.id);
      let present = 0;
      let late = 0;
      let absent = 0;
      let unmarked = 0;
      let faceEnrolledCount = 0;

      for (const stu of classStudents) {
        if (Array.isArray(stu.faceDescriptor) && stu.faceDescriptor.length === 128) {
          faceEnrolledCount += 1;
        }
        const entry = selectedDateStatusMap.get(stu.id);
        if (!entry) unmarked += 1;
        else if (entry.status === 'present') present += 1;
        else if (entry.status === 'late') late += 1;
        else if (entry.status === 'absent') absent += 1;
      }

      const attended = present + late;
      const rate =
        classStudents.length > 0 ? Math.round((attended / classStudents.length) * 100) : 0;

      return {
        cls,
        totalStudents: classStudents.length,
        faceEnrolledCount,
        present,
        late,
        absent,
        unmarked,
        attended,
        rate,
      };
    });
  }, [classes, activeStudents, selectedDateStatusMap]);

  // Overall attendance history per student (so any student's past dates are inspectable)
  const studentAttendanceHistoryMap = useMemo(() => {
    const map = new Map<
      string,
      Array<{ date: string; status: AttendanceStatus; updatedAt: string }>
    >();
    for (const rec of attendance) {
      for (const [stuId, st] of Object.entries(rec.entries || {})) {
        const arr = map.get(stuId) ?? [];
        arr.push({ date: rec.date, status: st, updatedAt: rec.updatedAt });
        map.set(stuId, arr);
      }
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => b.date.localeCompare(a.date));
    }
    return map;
  }, [attendance]);

  // Filtered students list for selected recordsDate
  const filteredRecordRows = useMemo(() => {
    const q = recordsSearch.trim().toLowerCase();
    return activeStudents
      .filter((s) => {
        if (recordsClassId !== 'all' && s.classId !== recordsClassId) return false;
        if (recordsSection !== 'all' && s.section !== recordsSection) return false;
        const entry = selectedDateStatusMap.get(s.id);
        const statusKey = entry?.status ?? 'unmarked';
        if (recordsStatusFilter !== 'all' && statusKey !== recordsStatusFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q)
        );
      })
      .map((s) => {
        const entry = selectedDateStatusMap.get(s.id);
        const history = studentAttendanceHistoryMap.get(s.id) ?? [];
        const totalPresentDays = history.filter(
          (h) => h.status === 'present' || h.status === 'late'
        ).length;
        const totalAbsentDays = history.filter((h) => h.status === 'absent').length;
        return {
          student: s,
          status: entry?.status ?? null,
          updatedAt: entry?.updatedAt ?? null,
          totalPresentDays,
          totalAbsentDays,
          totalRecordedDays: history.length,
        };
      })
      .sort((a, b) => {
        const classCmp = a.student.classId.localeCompare(b.student.classId);
        if (classCmp !== 0) return classCmp;
        return a.student.rollNo - b.student.rollNo;
      });
  }, [
    activeStudents,
    recordsClassId,
    recordsSection,
    recordsStatusFilter,
    recordsSearch,
    selectedDateStatusMap,
    studentAttendanceHistoryMap,
  ]);

  // Manual Attendance helpers (syncs straight with scanDate, Face Scanner, Profile & Sheet)
  const manualSectionOptions = useMemo(() => {
    if (filterClassId === 'all') {
      const set = new Set<string>();
      classes.forEach((c) => c.sections.forEach((sec) => set.add(sec)));
      return Array.from(set).sort();
    }
    return classMap.get(filterClassId)?.sections ?? ['A'];
  }, [filterClassId, classes, classMap]);

  const manualRows = useMemo(() => {
    const q = manualSearch.trim().toLowerCase();
    return activeStudents
      .filter((s) => {
        if (filterClassId !== 'all' && s.classId !== filterClassId) return false;
        if (manualSectionFilter !== 'all' && s.section !== manualSectionFilter) return false;
        const st = todayMarkedMap.get(s.id) ?? 'unmarked';
        if (manualStatusFilter !== 'all' && st !== manualStatusFilter) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q) ||
          s.phone.toLowerCase().includes(q)
        );
      })
      .map((s) => {
        const history = studentAttendanceHistoryMap.get(s.id) ?? [];
        const presentDays = history.filter((h) => h.status === 'present').length;
        const lateDays = history.filter((h) => h.status === 'late').length;
        const absentDays = history.filter((h) => h.status === 'absent').length;
        return {
          student: s,
          todayStatus: todayMarkedMap.get(s.id) ?? null,
          presentDays,
          lateDays,
          absentDays,
          totalRecorded: history.length,
        };
      })
      .sort((a, b) => {
        const classCmp = a.student.classId.localeCompare(b.student.classId);
        if (classCmp !== 0) return classCmp;
        return a.student.rollNo - b.student.rollNo;
      });
  }, [
    activeStudents,
    filterClassId,
    manualSectionFilter,
    manualStatusFilter,
    manualSearch,
    todayMarkedMap,
    studentAttendanceHistoryMap,
  ]);

  const manualSummaryCounts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let unmarked = 0;
    for (const s of activeStudents) {
      if (filterClassId !== 'all' && s.classId !== filterClassId) continue;
      if (manualSectionFilter !== 'all' && s.section !== manualSectionFilter) continue;
      const st = todayMarkedMap.get(s.id);
      if (st === 'present') present += 1;
      else if (st === 'late') late += 1;
      else if (st === 'absent') absent += 1;
      else unmarked += 1;
    }
    return {
      total: present + late + absent + unmarked,
      present,
      late,
      absent,
      unmarked,
    };
  }, [activeStudents, filterClassId, manualSectionFilter, todayMarkedMap]);

  const handleManualSingleMark = useCallback(
    async (stu: Student, status: AttendanceStatus, targetDate = scanDate) => {
      const autoLate =
        status === 'present' && isAfterCutoffTime(lateEntryCutoffTime, targetDate);
      const effectiveStatus: AttendanceStatus = autoLate ? 'late' : status;
      const res = await onMarkFaceAttendanceFast(
        targetDate,
        stu.classId,
        stu.section,
        stu.id,
        effectiveStatus
      );
      const finalStatus = res.appliedStatus ?? effectiveStatus;
      setManualFeedback(
        res.ok
          ? `${stu.name} (${stu.studentCode}) marked ${finalStatus.toUpperCase()}${
              finalStatus === 'late' && status === 'present' && formattedCutoff
                ? ` (auto after ${formattedCutoff})`
                : ''
            } for ${targetDate} — saved to Profile & Sheet.`
          : res.error || 'Could not mark attendance.'
      );
    },
    [onMarkFaceAttendanceFast, scanDate, lateEntryCutoffTime, formattedCutoff]
  );

  const handleManualBulkStatus = useCallback(
    async (status: AttendanceStatus, onlyUnmarked: boolean) => {
      const candidates = manualRows
        .filter((r) => (onlyUnmarked ? r.todayStatus === null : true))
        .map((r) => r.student);
      if (candidates.length === 0) {
        setManualFeedback(
          onlyUnmarked
            ? 'All filtered students already have attendance marked for this date.'
            : 'No students match the current filter.'
        );
        return;
      }

      if (onMarkBulkAttendance) {
        const grouped = new Map<string, { classId: string; section: string; ids: string[] }>();
        for (const stu of candidates) {
          const key = `${stu.classId}__${stu.section}`;
          const bucket = grouped.get(key) ?? {
            classId: stu.classId,
            section: stu.section,
            ids: [],
          };
          bucket.ids.push(stu.id);
          grouped.set(key, bucket);
        }
        grouped.forEach((b) => {
          onMarkBulkAttendance(scanDate, b.classId, b.section, b.ids, status);
        });
      } else {
        await Promise.all(
          candidates.map((stu) =>
            onMarkFaceAttendanceFast(scanDate, stu.classId, stu.section, stu.id, status)
          )
        );
      }

      setManualFeedback(
        `Marked ${candidates.length} student(s) as ${status.toUpperCase()} for ${scanDate} — synced to Profiles & Sheet.`
      );
    },
    [manualRows, onMarkBulkAttendance, onMarkFaceAttendanceFast, scanDate]
  );

  const recordsKpi = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    let unmarked = 0;
    const baseStudents = activeStudents.filter((s) => {
      if (recordsClassId !== 'all' && s.classId !== recordsClassId) return false;
      if (recordsSection !== 'all' && s.section !== recordsSection) return false;
      return true;
    });
    for (const stu of baseStudents) {
      const st = selectedDateStatusMap.get(stu.id)?.status;
      if (!st) unmarked += 1;
      else if (st === 'present') present += 1;
      else if (st === 'late') late += 1;
      else if (st === 'absent') absent += 1;
    }
    const rate =
      baseStudents.length > 0
        ? Math.round(((present + late) / baseStudents.length) * 100)
        : 0;
    return { total: baseStudents.length, present, late, absent, unmarked, rate };
  }, [activeStudents, recordsClassId, recordsSection, selectedDateStatusMap]);

  const inspectedHistoryStudent = useMemo(
    () =>
      historyStudentId ? activeStudents.find((s) => s.id === historyStudentId) ?? null : null,
    [activeStudents, historyStudentId]
  );

  // =========================================================================
  // ADMIN FACE ENROLLMENT (NO PHOTO UPLOADED OR OVERWRITTEN!)
  // =========================================================================
  const filteredEnrollStudents = useMemo(() => {
    const q = enrollSearch.trim().toLowerCase();
    return activeStudents
      .filter((s) => {
        if (enrollClassFilter !== 'all' && s.classId !== enrollClassFilter) return false;
        const hasFace = Array.isArray(s.faceDescriptor) && s.faceDescriptor.length === 128;
        if (enrollStatusFilter === 'enrolled' && !hasFace) return false;
        if (enrollStatusFilter === 'pending' && hasFace) return false;
        if (!q) return true;
        return (
          s.studentCode.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q) ||
          String(s.rollNo).includes(q) ||
          s.phone.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.studentCode.localeCompare(b.studentCode));
  }, [activeStudents, enrollSearch, enrollClassFilter, enrollStatusFilter]);

  useEffect(() => {
    if (!selectedStudentId && filteredEnrollStudents.length > 0) {
      setSelectedStudentId(filteredEnrollStudents[0].id);
    }
  }, [filteredEnrollStudents, selectedStudentId]);

  const selectedStudent = useMemo(
    () => activeStudents.find((s) => s.id === selectedStudentId) ?? null,
    [activeStudents, selectedStudentId]
  );

  // Enroll from Webcam (descriptor-only; NEVER touches photoUrl)
  const handleAssignFaceFromCamera = useCallback(async () => {
    if (!selectedStudent || !enrollVideoRef.current || !modelsReady) return;
    const video = enrollVideoRef.current;
    if (video.readyState < 2 || video.videoWidth === 0) {
      setEnrollFeedback({
        type: 'error',
        text: 'Webcam stream is not ready yet. Wait a second and try again.',
      });
      return;
    }

    setEnrollBusy(true);
    setEnrollFeedback(null);
    try {
      const result = await faceapi
        .detectSingleFace(
          video,
          new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 })
        )
        .withFaceLandmarks(true)
        .withFaceDescriptor();

      if (!result) {
        setEnrollFeedback({
          type: 'error',
          text: 'No clear face detected in front of camera. Look directly at the camera with good lighting.',
        });
        return;
      }

      const descriptorArr = Array.from(result.descriptor);
      const saveRes = await onEnrollStudentFace(selectedStudent.id, descriptorArr);
      if (!saveRes.ok) {
        setEnrollFeedback({
          type: 'error',
          text: saveRes.error || 'Failed to save face template to database.',
          missingFaceColumns: saveRes.missingFaceColumns,
        });
        return;
      }

      setEnrollFeedback({
        type: 'success',
        text: saveRes.syncedToSupabase
          ? `Face ID assigned to ${selectedStudent.name} (${selectedStudent.studentCode}) cleanly (~1.5 KB vector saved, profile photo untouched).`
          : `Face ID assigned to ${selectedStudent.name} (${selectedStudent.studentCode}) locally.`,
      });
    } catch (err) {
      setEnrollFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? `Capture failed: ${err.message}`
            : 'Could not extract face template.',
      });
    } finally {
      setEnrollBusy(false);
    }
  }, [selectedStudent, modelsReady, onEnrollStudentFace]);

  // Enroll from Image Src in-memory ONLY (never writes photoUrl)
  const handleAssignFaceFromImageSrc = useCallback(
    async (imageSrc: string) => {
      if (!selectedStudent || !modelsReady) return;
      setEnrollBusy(true);
      setEnrollFeedback(null);
      try {
        const imgEl = await loadImageElement(imageSrc);
        const result = await faceapi
          .detectSingleFace(
            imgEl,
            new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.4 })
          )
          .withFaceLandmarks(true)
          .withFaceDescriptor();

        if (!result) {
          setEnrollFeedback({
            type: 'error',
            text: 'No clear front-facing face found in this image. Please use a clear portrait photo or webcam capture.',
          });
          return;
        }

        const descriptorArr = Array.from(result.descriptor);
        const saveRes = await onEnrollStudentFace(selectedStudent.id, descriptorArr);
        if (!saveRes.ok) {
          setEnrollFeedback({
            type: 'error',
            text: saveRes.error || 'Failed to save face template to database.',
            missingFaceColumns: saveRes.missingFaceColumns,
          });
          return;
        }

        setEnrollFeedback({
          type: 'success',
          text: saveRes.syncedToSupabase
            ? `Face ID generated & saved for ${selectedStudent.name} (${selectedStudent.studentCode}) without storing any extra image.`
            : `Face ID assigned to ${selectedStudent.name} (${selectedStudent.studentCode}).`,
        });
      } catch (err) {
        setEnrollFeedback({
          type: 'error',
          text:
            err instanceof Error
              ? err.message
              : 'Could not process selected photo for face enrollment.',
        });
      } finally {
        setEnrollBusy(false);
      }
    },
    [selectedStudent, modelsReady, onEnrollStudentFace]
  );

  const handleEnrollFileUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file || !selectedStudent) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          void handleAssignFaceFromImageSrc(reader.result);
        }
      };
      reader.readAsDataURL(file);
    },
    [selectedStudent, handleAssignFaceFromImageSrc]
  );

  const handleRemoveStudentFace = useCallback(async () => {
    if (!selectedStudent) return;
    setEnrollBusy(true);
    setEnrollFeedback(null);
    const res = await onEnrollStudentFace(selectedStudent.id, null);
    setEnrollBusy(false);
    if (!res.ok) {
      setEnrollFeedback({
        type: 'error',
        text: res.error || 'Could not remove student face template.',
        missingFaceColumns: res.missingFaceColumns,
      });
      return;
    }
    setEnrollFeedback({
      type: 'success',
      text: `Removed Face ID for ${selectedStudent.name} (${selectedStudent.studentCode}).`,
    });
  }, [selectedStudent, onEnrollStudentFace]);

  const handleCopySql = useCallback(() => {
    navigator.clipboard.writeText(FACE_SQL_MIGRATION).then(() => {
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2500);
    });
  }, []);

  const markedPresentTodayCount = useMemo(() => {
    let count = 0;
    for (const st of todayMarkedMap.values()) {
      if (st === 'present' || st === 'late') count += 1;
    }
    return count;
  }, [todayMarkedMap]);

  const todayStr = getTodayDateString();
  const yesterdayStr = getYesterdayDateString();

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ScanFace className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">
                Face Verification Attendance
              </h1>
              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                <Zap className="h-3 w-3" /> Fast Kiosk Mode
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-500">
              Assign Face ID to Student ID without saving extra photos, scan students in real
              time, and check class-wise or date-wise attendance history.
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveMode('scanner')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
              activeMode === 'scanner'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Camera className="h-4 w-4" />
            Live Face Scanner
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('manual')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
              activeMode === 'manual'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            Manual Attendance
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('records')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
              activeMode === 'records'
                ? 'bg-teal-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            Attendance Records
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveMode('enroll')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-all ${
                activeMode === 'enroll'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserPlus className="h-4 w-4" />
              Assign Student Face ({allEnrolledEntries.length}/{activeStudents.length})
            </button>
          )}
        </div>
      </div>

      {/* Model Readiness Strip */}
      {(modelsLoading || modelError) && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            modelError
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-indigo-200 bg-indigo-50 text-indigo-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {modelsLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600" />
            )}
            <span className="font-medium">
              {modelError ?? 'Loading fast on-device face recognition models (~6 MB)...'}
            </span>
          </div>
          {modelError && (
            <button
              type="button"
              onClick={() => {
                setModelsLoading(true);
                setModelError(null);
                ensureFaceModelsLoaded()
                  .then(() => {
                    setModelsReady(true);
                    setModelsLoading(false);
                  })
                  .catch((err) => {
                    setModelsLoading(false);
                    setModelError(err instanceof Error ? err.message : 'Retry failed');
                  });
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          )}
        </div>
      )}

      {/* Quick KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Enrolled Student Faces</p>
          <p className="mt-1 font-mono text-2xl font-bold text-indigo-600">
            {allEnrolledEntries.length}
            <span className="ml-1 text-xs font-normal text-slate-400">
              / {activeStudents.length}
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Marked Today ({scanDate})</p>
          <p className="mt-1 font-mono text-2xl font-bold text-emerald-600">
            {markedPresentTodayCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Recorded Days</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {recordedDateSummaries.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Recognition Speed</p>
          <p className="mt-1 font-mono text-2xl font-bold text-teal-600">
            {scanFpsMs !== null ? `${scanFpsMs}ms` : modelsReady ? 'Ready' : 'Loading'}
          </p>
        </div>
      </div>

      {/* =====================================================================
          MODE 1: LIVE FAST KIOSK FACE SCANNER
      ===================================================================== */}
      {activeMode === 'scanner' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Camera Feed & Controls */}
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              {/* Scanner Toolbar */}
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Attendance Date
                  </label>
                  <input
                    type="date"
                    value={scanDate}
                    onChange={(e) => setScanDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Mark Status As
                  </label>
                  <select
                    value={scanStatusMode}
                    onChange={(e) =>
                      setScanStatusMode(e.target.value === 'late' ? 'late' : 'present')
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="present">
                      {isPastCutoffNow && formattedCutoff
                        ? `Present → Auto Late (after ${formattedCutoff})`
                        : 'Present (On Time)'}
                    </option>
                    <option value="late">Late Arrival</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Class Scope
                  </label>
                  <select
                    value={filterClassId}
                    onChange={(e) => setFilterClassId(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="all">
                      All Classes ({allEnrolledEntries.length} Faces)
                    </option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {formattedCutoff && (
                <div
                  className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    isPastCutoffNow
                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 shrink-0" />
                    {isPastCutoffNow
                      ? `Late cutoff (${formattedCutoff}) passed — face scans now automatically mark LATE${
                          autoLateSmsEnabled ? ' & send Late SMS.' : '.'
                        }`
                      : `Late cutoff active: ${formattedCutoff} (scans after this time will auto-mark LATE${
                          autoLateSmsEnabled ? ' & send SMS' : ''
                        }).`}
                  </span>
                  {autoLateSmsEnabled ? (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                      Auto Late SMS ON
                    </span>
                  ) : (
                    <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700">
                      Auto Late SMS OFF
                    </span>
                  )}
                </div>
              )}

              {/* Camera Viewport */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                <video
                  ref={scannerVideoRef}
                  playsInline
                  muted
                  className={`block h-auto max-h-[440px] w-full object-contain ${
                    mirrorPreview ? '-scale-x-100' : ''
                  }`}
                />
                <canvas
                  ref={scannerOverlayRef}
                  className={`pointer-events-none absolute inset-0 h-full w-full ${
                    mirrorPreview ? '-scale-x-100' : ''
                  }`}
                />

                {!cameraActive && (
                  <div className="flex min-h-[280px] flex-col items-center justify-center p-6 text-center text-white sm:min-h-[340px]">
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
                      <ScanFace className="h-8 w-8" />
                    </div>
                    <h3 className="text-base font-bold">Fast Walk-Through Face Scanner</h3>
                    <p className="mt-1 max-w-md text-xs text-slate-300">
                      {scannerEnrolledEntries.length === 0
                        ? 'No students in this scope have a Face ID assigned yet. Admin can assign faces in the "Assign Student Face" tab.'
                        : `${scannerEnrolledEntries.length} enrolled student faces ready for instant verification.`}
                    </p>
                    <button
                      type="button"
                      disabled={!modelsReady}
                      onClick={() => void startScannerCamera()}
                      className="mt-4 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Camera className="h-4 w-4" />
                      {modelsReady ? 'Start Live Scanner' : 'Loading AI Models...'}
                    </button>
                  </div>
                )}

                {cameraActive && (
                  <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 rounded-lg bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    LIVE · {scannerEnrolledEntries.length} Faces Active
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{cameraError}</span>
                </div>
              )}

              {/* Bottom Camera Controls */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-600">{scannerLiveNote}</p>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    title="Toggle beep chime"
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    Beep {soundEnabled ? 'On' : 'Off'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setMirrorPreview((v) => !v)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {mirrorPreview ? 'Unmirror' : 'Mirror'}
                  </button>

                  {cameraActive && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          const next = facingMode === 'user' ? 'environment' : 'user';
                          setFacingMode(next);
                          setMirrorPreview(next === 'user');
                          void startScannerCamera(next);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Switch Cam
                      </button>

                      <button
                        type="button"
                        onClick={stopScannerCamera}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <CameraOff className="h-3.5 w-3.5" />
                        Stop
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Instant Match Banner & Live Verified Log */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900">
                  Last Verified Student
                </h2>
                <span className="text-[11px] font-semibold text-slate-400">
                  Instant Queue-Free Check-in
                </span>
              </div>

              {lastVerifiedCard ? (
                <div
                  className={`flex items-center gap-3.5 rounded-xl border p-3.5 ${
                    lastVerifiedCard.status === 'late'
                      ? 'border-amber-300 bg-amber-50/80'
                      : 'border-emerald-200 bg-emerald-50/70'
                  }`}
                >
                  {lastVerifiedCard.photoUrl ? (
                    <img
                      src={lastVerifiedCard.photoUrl}
                      alt={lastVerifiedCard.studentName}
                      className={`h-16 w-16 shrink-0 rounded-xl border object-cover ${
                        lastVerifiedCard.status === 'late'
                          ? 'border-amber-300'
                          : 'border-emerald-200'
                      }`}
                    />
                  ) : (
                    <div
                      className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl text-lg font-bold ${
                        lastVerifiedCard.status === 'late'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {lastVerifiedCard.studentName.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-base font-bold text-slate-900">
                        {lastVerifiedCard.studentName}
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 font-mono text-xs font-bold text-indigo-700 shadow-xs">
                        {lastVerifiedCard.studentCode}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {lastVerifiedCard.classLabel} · Sec {lastVerifiedCard.section} · Roll{' '}
                      {lastVerifiedCard.rollNo}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-white ${
                          lastVerifiedCard.status === 'late'
                            ? 'bg-amber-600'
                            : 'bg-emerald-600'
                        }`}
                      >
                        {lastVerifiedCard.status === 'late' ? (
                          <Clock className="h-3 w-3" />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" />
                        )}
                        {lastVerifiedCard.alreadyMarked
                          ? `Already ${lastVerifiedCard.status.toUpperCase()}`
                          : `Marked ${lastVerifiedCard.status.toUpperCase()}`}
                      </span>
                      <span
                        className={
                          lastVerifiedCard.status === 'late'
                            ? 'text-amber-900'
                            : 'text-emerald-800'
                        }
                      >
                        Match {lastVerifiedCard.confidence}% · {lastVerifiedCard.timeLabel}
                      </span>
                      {lastVerifiedCard.syncedToSupabase !== undefined && (
                        <span className="text-slate-600">
                          {lastVerifiedCard.syncedToSupabase ? '· Saved to DB' : '· Local Saved'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center">
                  <UserCheck className="mb-2 h-8 w-8 text-slate-300" />
                  <p className="text-xs font-semibold text-slate-500">
                    Waiting for first verified student...
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    Recent Face Attendance Scans ({recentScans.length})
                  </h2>
                </div>
                {recentScans.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setRecentScans([])}
                    className="text-xs font-semibold text-slate-400 hover:text-slate-600"
                  >
                    Clear List
                  </button>
                )}
              </div>

              {recentScans.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">
                  Verified students will appear here automatically as they walk past the camera.
                </p>
              ) : (
                <div className="max-h-[340px] space-y-2 overflow-y-auto pr-1">
                  {recentScans.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {log.photoUrl ? (
                          <img
                            src={log.photoUrl}
                            alt={log.studentName}
                            className="h-9 w-9 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-700">
                            {log.studentName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => {
                              const found = students.find((s) => s.id === log.studentId);
                              if (found && onViewStudent) onViewStudent(found);
                            }}
                            className="block truncate text-left text-xs font-bold text-slate-900 hover:text-indigo-600"
                          >
                            {log.studentName}
                          </button>
                          <p className="truncate text-[11px] text-slate-500">
                            {log.studentCode} · {log.classLabel} ({log.section})
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right">
                        <span
                          className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                            log.status === 'late'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {log.status}
                        </span>
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                          {log.timeLabel}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 1B: MANUAL ATTENDANCE ALONGSIDE FACE VERIFICATION
      ===================================================================== */}
      {activeMode === 'manual' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Manual Daily Attendance ({scanDate})
                </h2>
                <p className="text-xs text-slate-500">
                  Take or update attendance manually alongside Face Scanner — syncs automatically to
                  each Student Profile, Attendance Sheet, and Class Register.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && onToggleAutoAbsentSms && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoAbsentSmsEnabled}
                    onClick={onToggleAutoAbsentSms}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      autoAbsentSmsEnabled
                        ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Auto Absent SMS: {autoAbsentSmsEnabled ? 'ON' : 'OFF'}
                  </button>
                )}
                {isAdmin && onToggleAutoLateSms && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoLateSmsEnabled}
                    onClick={onToggleAutoLateSms}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      autoLateSmsEnabled
                        ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    Auto Late SMS: {autoLateSmsEnabled ? 'ON' : 'OFF'}
                  </button>
                )}
                {lateEntryCutoffTime && formatCutoffTime12h(lateEntryCutoffTime) && (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 text-xs font-semibold text-amber-800 whitespace-nowrap shrink-0"
                    title="Face scans and Present marks after this time today are automatically saved as Late"
                  >
                    <Clock className="h-3.5 w-3.5" />
                    Late after {formatCutoffTime12h(lateEntryCutoffTime)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleManualBulkStatus('present', false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark Filtered Present
                </button>
                <button
                  type="button"
                  onClick={() => void handleManualBulkStatus('absent', true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                >
                  <X className="h-3.5 w-3.5" />
                  Mark Remaining Absent
                </button>
              </div>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Attendance Date
                </label>
                <input
                  type="date"
                  value={scanDate}
                  onChange={(e) => setScanDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Class
                </label>
                <select
                  value={filterClassId}
                  onChange={(e) => {
                    setFilterClassId(e.target.value);
                    setManualSectionFilter('all');
                  }}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="all">All Classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Section
                </label>
                <select
                  value={manualSectionFilter}
                  onChange={(e) => setManualSectionFilter(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="all">All Sections</option>
                  {manualSectionOptions.map((sec) => (
                    <option key={sec} value={sec}>
                      Section {sec}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Filter Status
                </label>
                <select
                  value={manualStatusFilter}
                  onChange={(e) =>
                    setManualStatusFilter(
                      e.target.value as 'all' | AttendanceStatus | 'unmarked'
                    )
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="all">All Students</option>
                  <option value="unmarked">Unmarked Only</option>
                  <option value="present">Present Only</option>
                  <option value="late">Late Only</option>
                  <option value="absent">Absent Only</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Search Student
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={manualSearch}
                    onChange={(e) => setManualSearch(e.target.value)}
                    placeholder="Name, ID, Roll or Phone..."
                    className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-8 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Live Scope Summary */}
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-2.5 text-xs font-semibold">
              <span className="text-slate-700">Total: {manualSummaryCounts.total}</span>
              <span className="text-emerald-700">Present: {manualSummaryCounts.present}</span>
              <span className="text-amber-700">Late: {manualSummaryCounts.late}</span>
              <span className="text-rose-700">Absent: {manualSummaryCounts.absent}</span>
              <span className="text-slate-500">Unmarked: {manualSummaryCounts.unmarked}</span>
            </div>

            {manualFeedback && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                <span>{manualFeedback}</span>
                <button
                  type="button"
                  onClick={() => setManualFeedback(null)}
                  className="rounded p-0.5 text-emerald-700 hover:bg-emerald-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Manual Student Table */}
            {manualRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-400">
                No students match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                      <th className="px-3 py-2.5">Roll</th>
                      <th className="px-3 py-2.5">Student</th>
                      <th className="px-3 py-2.5">Class / Sec</th>
                      <th className="px-3 py-2.5 text-center">Overall Record</th>
                      <th className="px-3 py-2.5 text-right">Mark Attendance ({scanDate})</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {manualRows.map((row) => {
                      const cls = classMap.get(row.student.classId);
                      return (
                        <tr key={row.student.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-800">
                            {row.student.rollNo}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => onViewStudent?.(row.student)}
                              className="font-bold text-slate-900 hover:text-indigo-600 text-left"
                            >
                              {row.student.name}
                            </button>
                            <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                              {row.student.studentCode}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-slate-600">
                            {cls?.code ?? cls?.name ?? '—'} · Sec {row.student.section}
                          </td>
                          <td className="px-3 py-2.5 text-center font-mono text-[11px]">
                            <span className="font-bold text-emerald-700">
                              {row.presentDays + row.lateDays}P
                            </span>
                            <span className="mx-1 text-slate-300">·</span>
                            <span className="font-bold text-rose-600">{row.absentDays}A</span>
                            <span className="ml-1 text-slate-400">({row.totalRecorded}d)</span>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleManualSingleMark(row.student, 'present')}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  row.todayStatus === 'present'
                                    ? 'border-emerald-600 bg-emerald-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:text-emerald-700'
                                }`}
                              >
                                <Check className="h-3.5 w-3.5" />
                                Present
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleManualSingleMark(row.student, 'late')}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  row.todayStatus === 'late'
                                    ? 'border-amber-500 bg-amber-500 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300 hover:text-amber-700'
                                }`}
                              >
                                <Clock className="h-3.5 w-3.5" />
                                Late
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleManualSingleMark(row.student, 'absent')}
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                                  row.todayStatus === 'absent'
                                    ? 'border-rose-600 bg-rose-600 text-white'
                                    : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:text-rose-700'
                                }`}
                              >
                                <X className="h-3.5 w-3.5" />
                                Absent
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 2: ATTENDANCE RECORDS & HISTORY (BY DATE, CLASS & STUDENT)
      ===================================================================== */}
      {activeMode === 'records' && (
        <div className="space-y-5">
          {/* Date & Filter Controls */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Select Date
                  </label>
                  <div className="relative">
                    <Calendar className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="date"
                      value={recordsDate}
                      onChange={(e) => setRecordsDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 py-2 pr-2.5 pl-8 text-sm font-medium text-slate-800 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Class
                  </label>
                  <select
                    value={recordsClassId}
                    onChange={(e) => {
                      setRecordsClassId(e.target.value);
                      setRecordsSection('all');
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="all">All Classes</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>
                        {cls.name} ({cls.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Section
                  </label>
                  <select
                    value={recordsSection}
                    onChange={(e) => setRecordsSection(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="all">All Sections</option>
                    {recordsSectionOptions.map((sec) => (
                      <option key={sec} value={sec}>
                        Section {sec}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Status
                  </label>
                  <select
                    value={recordsStatusFilter}
                    onChange={(e) =>
                      setRecordsStatusFilter(
                        e.target.value as 'all' | AttendanceStatus | 'unmarked'
                      )
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="all">All Statuses</option>
                    <option value="present">Present</option>
                    <option value="late">Late</option>
                    <option value="absent">Absent</option>
                    <option value="unmarked">Not Marked</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Search Student
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={recordsSearch}
                      onChange={(e) => setRecordsSearch(e.target.value)}
                      placeholder="Name, ID or Roll..."
                      className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-8 text-sm text-slate-800 focus:border-teal-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRecordsDate(todayStr)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                    recordsDate === todayStr
                      ? 'bg-teal-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setRecordsDate(yesterdayStr)}
                  className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                    recordsDate === yesterdayStr
                      ? 'bg-teal-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Yesterday
                </button>
              </div>
            </div>

            {/* Selected Date Summary Strip */}
            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 sm:grid-cols-5">
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5">
                <p className="text-[11px] font-semibold text-slate-500">Total Students</p>
                <p className="font-mono text-lg font-bold text-slate-900">{recordsKpi.total}</p>
              </div>
              <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5">
                <p className="text-[11px] font-semibold text-emerald-700">Present</p>
                <p className="font-mono text-lg font-bold text-emerald-700">
                  {recordsKpi.present}
                </p>
              </div>
              <div className="rounded-xl bg-amber-50 px-3.5 py-2.5">
                <p className="text-[11px] font-semibold text-amber-700">Late</p>
                <p className="font-mono text-lg font-bold text-amber-700">
                  {recordsKpi.late}
                </p>
              </div>
              <div className="rounded-xl bg-rose-50 px-3.5 py-2.5">
                <p className="text-[11px] font-semibold text-rose-700">Absent / Unmarked</p>
                <p className="font-mono text-lg font-bold text-rose-700">
                  {recordsKpi.absent + recordsKpi.unmarked}
                </p>
              </div>
              <div className="rounded-xl bg-teal-50 px-3.5 py-2.5">
                <p className="text-[11px] font-semibold text-teal-700">Attendance Rate</p>
                <p className="font-mono text-lg font-bold text-teal-700">{recordsKpi.rate}%</p>
              </div>
            </div>
          </div>

          {/* Class Breakdown + Previous Dates History */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Class-wise Summary for Selected Date */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Users className="h-4 w-4 text-teal-600" />
                  Class-Wise Attendance ({recordsDate === todayStr ? 'Today' : recordsDate})
                </h2>
                {recordsClassId !== 'all' && (
                  <button
                    type="button"
                    onClick={() => {
                      setRecordsClassId('all');
                      setRecordsSection('all');
                    }}
                    className="text-xs font-semibold text-teal-600 hover:underline"
                  >
                    Show All Classes
                  </button>
                )}
              </div>

              {classBreakdownForDate.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No classes configured yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase text-slate-500">
                        <th className="py-2 pr-3">Class</th>
                        <th className="px-2 py-2 text-center">Total</th>
                        <th className="px-2 py-2 text-center text-emerald-700">Present</th>
                        <th className="px-2 py-2 text-center text-amber-700">Late</th>
                        <th className="px-2 py-2 text-center text-rose-700">Absent/Unm.</th>
                        <th className="py-2 pl-2 text-right">Rate</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {classBreakdownForDate.map((row) => {
                        const isSelected = recordsClassId === row.cls.id;
                        return (
                          <tr
                            key={row.cls.id}
                            onClick={() => {
                              setRecordsClassId(isSelected ? 'all' : row.cls.id);
                              setRecordsSection('all');
                            }}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-2.5 pr-3">
                              <span className="font-bold text-slate-900">{row.cls.name}</span>
                              <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                                {row.cls.code}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-semibold text-slate-700">
                              {row.totalStudents}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-bold text-emerald-600">
                              {row.present}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-bold text-amber-600">
                              {row.late}
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono font-semibold text-rose-600">
                              {row.absent + row.unmarked}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono font-bold text-teal-700">
                              {row.rate}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Previous Recorded Dates Selector */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <History className="h-4 w-4 text-indigo-600" />
                  Recorded Dates History
                </h2>
                <span className="text-[11px] font-semibold text-slate-400">
                  Click a date to inspect
                </span>
              </div>

              {recordedDateSummaries.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center">
                  <Clock className="mb-2 h-7 w-7 text-slate-300" />
                  <p className="text-xs font-medium text-slate-500">
                    No attendance records saved yet. Start scanning faces or mark from Class
                    Register.
                  </p>
                </div>
              ) : (
                <div className="max-h-[290px] space-y-1.5 overflow-y-auto pr-1">
                  {recordedDateSummaries.map((item) => {
                    const active = item.date === recordsDate;
                    return (
                      <button
                        key={item.date}
                        type="button"
                        onClick={() => setRecordsDate(item.date)}
                        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all ${
                          active
                            ? 'border-teal-500 bg-teal-50/70'
                            : 'border-slate-100 bg-slate-50/60 hover:border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {item.date}
                            </span>
                            {item.date === todayStr && (
                              <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                Today
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {item.classCount} {item.classCount === 1 ? 'class' : 'classes'} recorded
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 font-mono text-[11px] font-bold">
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">
                            P: {item.present}
                          </span>
                          {item.late > 0 && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                              L: {item.late}
                            </span>
                          )}
                          {item.absent > 0 && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-rose-800">
                              A: {item.absent}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Student-by-Student Attendance List & Individual History Modal/Card */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div
              className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${
                inspectedHistoryStudent ? 'lg:col-span-8' : 'lg:col-span-12'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  Student Attendance Sheet — {recordsDate} ({filteredRecordRows.length} students)
                </h2>
                <span className="text-[11px] text-slate-500">
                  Click &quot;Past Dates&quot; on any student to see every day they were present
                </span>
              </div>

              {filteredRecordRows.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No students match the selected date/class/status filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase text-slate-500">
                        <th className="py-2 pr-3">Student</th>
                        <th className="px-2 py-2">Class / Sec / Roll</th>
                        <th className="px-2 py-2 text-center">Face ID</th>
                        <th className="px-2 py-2 text-center">Total P / A</th>
                        <th className="px-2 py-2 text-center">{recordsDate} Status (Quick Edit)</th>
                        <th className="py-2 pl-2 text-right">History</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRecordRows.map((row) => {
                        const cls = classMap.get(row.student.classId);
                        const hasFace =
                          Array.isArray(row.student.faceDescriptor) &&
                          row.student.faceDescriptor.length === 128;
                        return (
                          <tr key={row.student.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 pr-3">
                              <button
                                type="button"
                                onClick={() => onViewStudent?.(row.student)}
                                className="font-bold text-slate-900 hover:text-indigo-600"
                              >
                                {row.student.name}
                              </button>
                              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                                {row.student.studentCode}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-slate-600">
                              {cls?.code ?? cls?.name ?? '—'} · Sec {row.student.section} · Roll{' '}
                              {row.student.rollNo}
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              <span
                                className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                                  hasFace
                                    ? 'bg-indigo-50 text-indigo-700'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {hasFace ? 'Assigned' : 'Not Set'}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-center font-mono text-[11px]">
                              <span className="font-bold text-emerald-700">
                                {row.totalPresentDays}P
                              </span>
                              <span className="mx-1 text-slate-300">/</span>
                              <span className="font-bold text-rose-600">
                                {row.totalAbsentDays}A
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-center">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleManualSingleMark(
                                      row.student,
                                      'present',
                                      recordsDate
                                    )
                                  }
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                    row.status === 'present'
                                      ? 'bg-emerald-600 text-white'
                                      : 'border border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:text-emerald-700'
                                  }`}
                                  title="Mark Present"
                                >
                                  P
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleManualSingleMark(row.student, 'late', recordsDate)
                                  }
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                    row.status === 'late'
                                      ? 'bg-amber-500 text-white'
                                      : 'border border-slate-200 bg-white text-slate-500 hover:border-amber-300 hover:text-amber-700'
                                  }`}
                                  title="Mark Late"
                                >
                                  L
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleManualSingleMark(row.student, 'absent', recordsDate)
                                  }
                                  className={`rounded px-2 py-0.5 text-[10px] font-bold transition-colors ${
                                    row.status === 'absent'
                                      ? 'bg-rose-600 text-white'
                                      : 'border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:text-rose-700'
                                  }`}
                                  title="Mark Absent"
                                >
                                  A
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 pl-2 text-right">
                              <button
                                type="button"
                                onClick={() => setHistoryStudentId(row.student.id)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                  historyStudentId === row.student.id
                                    ? 'bg-indigo-600 text-white'
                                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                <History className="h-3 w-3" />
                                Past Dates ({row.totalPresentDays}/{row.totalRecordedDays})
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {inspectedHistoryStudent && (
              <div className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-sm lg:col-span-4">
                <div className="mb-3 flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {inspectedHistoryStudent.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      ID: {inspectedHistoryStudent.studentCode} · Roll{' '}
                      {inspectedHistoryStudent.rollNo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHistoryStudentId(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    aria-label="Close student history"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {(() => {
                  const list = studentAttendanceHistoryMap.get(inspectedHistoryStudent.id) ?? [];
                  const presentCount = list.filter((i) => i.status === 'present').length;
                  const lateCount = list.filter((i) => i.status === 'late').length;
                  const absentCount = list.filter((i) => i.status === 'absent').length;
                  if (list.length === 0) {
                    return (
                      <p className="py-6 text-center text-xs text-slate-400">
                        No attendance history recorded for this student yet.
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg bg-emerald-50 px-2 py-1.5">
                          <p className="text-[10px] font-semibold text-emerald-700">Present</p>
                          <p className="font-mono text-sm font-bold text-emerald-700">
                            {presentCount}
                          </p>
                        </div>
                        <div className="rounded-lg bg-amber-50 px-2 py-1.5">
                          <p className="text-[10px] font-semibold text-amber-700">Late</p>
                          <p className="font-mono text-sm font-bold text-amber-700">{lateCount}</p>
                        </div>
                        <div className="rounded-lg bg-rose-50 px-2 py-1.5">
                          <p className="text-[10px] font-semibold text-rose-700">Absent</p>
                          <p className="font-mono text-sm font-bold text-rose-700">{absentCount}</p>
                        </div>
                      </div>

                      {onViewStudent && (
                        <button
                          type="button"
                          onClick={() => onViewStudent(inspectedHistoryStudent)}
                          className="w-full rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          Open Student Profile &amp; Full Attendance Report
                        </button>
                      )}

                      <div className="max-h-[340px] space-y-1.5 overflow-y-auto pr-1">
                        {list.map((item) => (
                          <button
                            key={item.date}
                            type="button"
                            onClick={() => setRecordsDate(item.date)}
                            className="flex w-full items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-left hover:bg-slate-100/70"
                          >
                            <span className="font-mono text-xs font-semibold text-slate-800">
                              {item.date}
                            </span>
                            <span
                              className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                                item.status === 'present'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : item.status === 'late'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {item.status}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODE 3: ADMIN FACE ENROLLMENT (VECTOR-ONLY, NO PHOTO SAVED)
      ===================================================================== */}
      {isAdmin && activeMode === 'enroll' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Student Picker */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Users className="h-4 w-4 text-indigo-600" />
                Select Student to Assign Face
              </h2>
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                {allEnrolledEntries.length}/{activeStudents.length} Assigned
              </span>
            </div>

            <div className="mb-3 space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={enrollSearch}
                  onChange={(e) => setEnrollSearch(e.target.value)}
                  placeholder="Search Student ID, Name, Roll or Phone..."
                  className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={enrollClassFilter}
                  onChange={(e) => setEnrollClassFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">All Classes</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name} ({cls.code})
                    </option>
                  ))}
                </select>

                <select
                  value={enrollStatusFilter}
                  onChange={(e) =>
                    setEnrollStatusFilter(
                      e.target.value as 'all' | 'enrolled' | 'pending'
                    )
                  }
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  <option value="all">All Status</option>
                  <option value="pending">Not Enrolled Only</option>
                  <option value="enrolled">Face Assigned Only</option>
                </select>
              </div>
            </div>

            <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
              {filteredEnrollStudents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">
                  No students match your search filter.
                </p>
              ) : (
                filteredEnrollStudents.map((stu) => {
                  const hasFace =
                    Array.isArray(stu.faceDescriptor) && stu.faceDescriptor.length === 128;
                  const cls = classMap.get(stu.classId);
                  const isSelected = selectedStudent?.id === stu.id;
                  return (
                    <button
                      key={stu.id}
                      type="button"
                      onClick={() => {
                        setSelectedStudentId(stu.id);
                        setEnrollFeedback(null);
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                        isSelected
                          ? 'border-indigo-500 bg-indigo-50/70 shadow-xs'
                          : 'border-slate-100 bg-white hover:border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {stu.photoUrl ? (
                          <img
                            src={stu.photoUrl}
                            alt={stu.name}
                            className="h-10 w-10 shrink-0 rounded-lg border border-slate-200 object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                            {stu.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-slate-900">
                              {stu.name}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700">
                              {stu.studentCode}
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-slate-500">
                            {cls?.code ?? cls?.name ?? '—'} · Sec {stu.section} · Roll{' '}
                            {stu.rollNo}
                          </p>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          hasFace
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {hasFace ? 'Face Ready' : 'Not Set'}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Fast Descriptor-Only Capture Panel */}
          <div className="space-y-4 lg:col-span-7">
            {selectedStudent ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="flex items-center gap-3">
                    {selectedStudent.photoUrl ? (
                      <img
                        src={selectedStudent.photoUrl}
                        alt={selectedStudent.name}
                        className="h-14 w-14 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-indigo-50 text-base font-bold text-indigo-700">
                        {selectedStudent.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {selectedStudent.name}
                        </h3>
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-xs font-bold text-indigo-700">
                          ID: {selectedStudent.studentCode}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {classMap.get(selectedStudent.classId)?.name ?? 'Class'} · Sec{' '}
                        {selectedStudent.section} · Roll {selectedStudent.rollNo}
                      </p>
                    </div>
                  </div>

                  {Array.isArray(selectedStudent.faceDescriptor) &&
                  selectedStudent.faceDescriptor.length === 128 ? (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Face ID Enrolled
                      </span>
                      <button
                        type="button"
                        disabled={enrollBusy}
                        onClick={() => void handleRemoveStudentFace()}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    </div>
                  ) : (
                    <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700">
                      Face Not Assigned Yet
                    </span>
                  )}
                </div>

                <div className="mb-4 flex items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span>
                    Fast &amp; Private: Only the ~1.5 KB numeric Face ID vector is saved to the
                    database — camera/upload pictures are never uploaded or shown on the
                    student&apos;s profile.
                  </span>
                </div>

                {enrollFeedback && (
                  <div
                    className={`mb-4 rounded-xl border p-3.5 text-xs ${
                      enrollFeedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-900'
                    }`}
                  >
                    <p className="font-semibold">{enrollFeedback.text}</p>
                    {enrollFeedback.missingFaceColumns && (
                      <div className="mt-3 rounded-lg border border-rose-300 bg-white p-3 text-slate-800">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                            <Database className="h-3.5 w-3.5 text-indigo-600" />
                            Run this SQL in Supabase SQL Editor:
                          </span>
                          <button
                            type="button"
                            onClick={handleCopySql}
                            className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
                          >
                            <Copy className="h-3 w-3" />
                            {sqlCopied ? 'Copied!' : 'Copy SQL'}
                          </button>
                        </div>
                        <pre className="overflow-x-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-emerald-300">
                          {FACE_SQL_MIGRATION}
                        </pre>
                      </div>
                    )}
                  </div>
                )}

                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                  <video
                    ref={enrollVideoRef}
                    playsInline
                    muted
                    className="block h-auto max-h-[340px] w-full -scale-x-100 object-contain"
                  />

                  {enrollCameraActive && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-44 w-36 rounded-3xl border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
                    </div>
                  )}

                  {!enrollCameraActive && (
                    <div className="flex min-h-[240px] flex-col items-center justify-center p-6 text-center text-white">
                      <Camera className="mb-2.5 h-10 w-10 text-indigo-300" />
                      <p className="text-sm font-bold">Scan Student Face via Camera</p>
                      <p className="mt-1 max-w-sm text-xs text-slate-300">
                        Position {selectedStudent.name} inside the frame and capture their Face ID
                        vector, or extract it from a photo below without saving any picture.
                      </p>
                      <button
                        type="button"
                        disabled={!modelsReady}
                        onClick={() => void startEnrollCamera()}
                        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        <Camera className="h-4 w-4" />
                        Open Enrollment Camera
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-3">
                  {enrollCameraActive && (
                    <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                      <button
                        type="button"
                        onClick={stopEnrollCamera}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Close Cam
                      </button>
                      <button
                        type="button"
                        disabled={enrollBusy || !modelsReady}
                        onClick={() => void handleAssignFaceFromCamera()}
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {enrollBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ScanFace className="h-4 w-4" />
                        )}
                        Capture &amp; Assign Face ID
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      ref={enrollFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleEnrollFileUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={enrollBusy || !modelsReady}
                      onClick={() => enrollFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Upload className="h-4 w-4 text-indigo-600" />
                      Upload Photo to Extract Face ID (Photo Not Saved)
                    </button>

                    {selectedStudent.photoUrl && (
                      <button
                        type="button"
                        disabled={enrollBusy || !modelsReady}
                        onClick={() => void handleAssignFaceFromImageSrc(selectedStudent.photoUrl!)}
                        className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                      >
                        <Sparkles className="h-4 w-4" />
                        Generate Face ID from Existing Profile Photo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[300px] items-center justify-center rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">
                Select an active student on the left to enroll or manage their Face ID.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
