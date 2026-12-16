import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as faceapi from '@vladmandic/face-api';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Database,
  Loader2,
  RefreshCw,
  ScanFace,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  CollegeClass,
  CollegeSettings,
  Student,
} from '../types/college';

interface FaceAttendanceViewProps {
  students: Student[];
  classes: CollegeClass[];
  classMap: Map<string, CollegeClass>;
  attendance: AttendanceRecord[];
  settings: CollegeSettings;
  isAdmin: boolean;
  onEnrollStudentFace: (
    studentId: string,
    faceDescriptor: number[] | null,
    photoUrl?: string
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
  ) => Promise<{ ok: boolean; syncedToSupabase?: boolean; error?: string }>;
  onViewStudent?: (student: Student) => void;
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

function captureVideoFrameAsJpeg(video: HTMLVideoElement): string | undefined {
  if (!video.videoWidth || !video.videoHeight) return undefined;
  const maxWidth = 360;
  const scale = Math.min(1, maxWidth / video.videoWidth);
  const w = Math.max(160, Math.round(video.videoWidth * scale));
  const h = Math.max(120, Math.round(video.videoHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.drawImage(video, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', 0.84);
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
  onEnrollStudentFace,
  onMarkFaceAttendanceFast,
  onViewStudent,
}: FaceAttendanceViewProps) {
  const [activeMode, setActiveMode] = useState<'scanner' | 'enroll'>('scanner');

  // Shared Model Load State
  const [modelsReady, setModelsReady] = useState(sharedModelsReady);
  const [modelsLoading, setModelsLoading] = useState(!sharedModelsReady);
  const [modelError, setModelError] = useState<string | null>(null);

  // Kiosk Scanner State
  const [scanDate, setScanDate] = useState<string>(getTodayDateString);
  const [scanStatusMode, setScanStatusMode] = useState<'present' | 'late'>('present');
  const [filterClassId, setFilterClassId] = useState<string>('all');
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

  // Enrollment (Admin) State
  const [enrollSearch, setEnrollSearch] = useState('');
  const [enrollClassFilter, setEnrollClassFilter] = useState('all');
  const [enrollStatusFilter, setEnrollStatusFilter] = useState<'all' | 'enrolled' | 'pending'>(
    'all'
  );
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [enrollCameraActive, setEnrollCameraActive] = useState(false);
  const [updatePhotoOnEnroll, setUpdatePhotoOnEnroll] = useState(true);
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

  // Fast Scanner Mutable Refs (avoid re-starting loop on every state change)
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const inFlightMarkSetRef = useRef<Set<string>>(new Set());

  // Pre-build Float32Array descriptors once per student update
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

  // Lookup map of today's attendance entries for chosen scanDate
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
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Load face recognition models immediately on section mount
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

  // Stop cameras on unmount or tab switch
  useEffect(() => {
    return () => {
      stopScannerCamera();
      stopEnrollCamera();
    };
  }, [stopScannerCamera, stopEnrollCamera]);

  useEffect(() => {
    if (activeMode === 'scanner') {
      stopEnrollCamera();
    } else {
      stopScannerCamera();
    }
  }, [activeMode, stopEnrollCamera, stopScannerCamera]);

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

              // Label pill on canvas (flip back text if preview mirrored)
              const labelText = match
                ? `${match.entry.student.name} (${match.confidence}%)`
                : 'Unrecognized Face';

              ctx.font = 'bold 14px Inter, system-ui, sans-serif';
              const textWidth = ctx.measureText(labelText).width;
              const pillW = textWidth + 16;
              const pillH = 24;
              const pillX = Math.max(4, Math.min(vw - pillW - 4, box.x));
              const pillY = box.y > 30 ? box.y - 28 : box.y + box.height + 6;

              ctx.fillStyle = match ? 'rgba(16, 185, 129, 0.92)' : 'rgba(245, 158, 11, 0.92)';
              ctx.fillRect(pillX, pillY, pillW, pillH);

              ctx.save();
              if (mirrorPreview) {
                // Keep text readable even when video+canvas are horizontally mirrored via CSS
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
                const existingStatusToday = todayMarkedRef.current.get(stu.id);
                const alreadyMarkedSame = existingStatusToday === currentStatusMode;

                if (nowMs - lastCooldown > SCAN_COOLDOWN_MS && !inFlightMarkSetRef.current.has(stu.id)) {
                  cooldownMapRef.current.set(stu.id, nowMs);
                  if (soundEnabledRef.current) {
                    playVerificationChime(audioCtxRef);
                  }

                  const clsName = classMap.get(stu.classId)?.code || classMap.get(stu.classId)?.name || 'Class';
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
                    status: currentStatusMode,
                    confidence: match.confidence,
                    timeLabel,
                    alreadyMarked: alreadyMarkedSame,
                  };

                  setLastVerifiedCard(logEntry);
                  setRecentScans((prev) => [logEntry, ...prev.filter((r) => r.studentId !== stu.id)].slice(0, 25));
                  setScannerLiveNote(
                    alreadyMarkedSame
                      ? `${stu.name} (${stu.studentCode}) already marked ${currentStatusMode.toUpperCase()} today.`
                      : `Verified ${stu.name} (${stu.studentCode}) — Marked ${currentStatusMode.toUpperCase()}!`
                  );

                  if (!alreadyMarkedSame) {
                    inFlightMarkSetRef.current.add(stu.id);
                    void onMarkFaceAttendanceFast(
                      currentDate,
                      stu.classId,
                      stu.section,
                      stu.id,
                      currentStatusMode
                    ).then((res) => {
                      inFlightMarkSetRef.current.delete(stu.id);
                      setRecentScans((prev) =>
                        prev.map((item) =>
                          item.id === logEntry.id
                            ? { ...item, syncedToSupabase: Boolean(res.syncedToSupabase) }
                            : item
                        )
                      );
                      setLastVerifiedCard((curr) =>
                        curr && curr.id === logEntry.id
                          ? { ...curr, syncedToSupabase: Boolean(res.syncedToSupabase) }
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
        // Ignore transient frame decode errors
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

  // Filtered Student List for Enrollment Tab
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

  // Enroll from Webcam Video Frame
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
      const snapshotUrl =
        updatePhotoOnEnroll || !selectedStudent.photoUrl
          ? captureVideoFrameAsJpeg(video)
          : undefined;

      const saveRes = await onEnrollStudentFace(
        selectedStudent.id,
        descriptorArr,
        snapshotUrl
      );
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
          ? `Face ID assigned to ${selectedStudent.name} (${selectedStudent.studentCode}) & saved to database.`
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
  }, [selectedStudent, modelsReady, updatePhotoOnEnroll, onEnrollStudentFace]);

  // Enroll from Existing Student Photo or Uploaded Image
  const handleAssignFaceFromImageSrc = useCallback(
    async (imageSrc: string, saveAsPhoto: boolean) => {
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
        const saveRes = await onEnrollStudentFace(
          selectedStudent.id,
          descriptorArr,
          saveAsPhoto ? imageSrc : undefined
        );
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
            ? `Face ID generated & saved to database for ${selectedStudent.name} (${selectedStudent.studentCode}).`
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
          void handleAssignFaceFromImageSrc(reader.result, true);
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
              Assign each student&apos;s Face ID to their Student ID once, then scan faces in
              real time for instant queue-free attendance saved straight to the database.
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
          <p className="text-xs font-medium text-slate-500">Session Face Scans</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
            {recentScans.length}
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
                    <option value="present">Present (On Time)</option>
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

              {/* Camera Viewport */}
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                <video
                  ref={scannerVideoRef}
                  playsInline
                  muted
                  className={`block w-full h-auto max-h-[440px] object-contain ${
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
            {/* Latest Verified Student Card */}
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
                <div className="flex items-center gap-3.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  {lastVerifiedCard.photoUrl ? (
                    <img
                      src={lastVerifiedCard.photoUrl}
                      alt={lastVerifiedCard.studentName}
                      className="h-16 w-16 shrink-0 rounded-xl border border-emerald-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-lg font-bold text-emerald-700">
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
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 text-white">
                        <CheckCircle2 className="h-3 w-3" />
                        {lastVerifiedCard.alreadyMarked
                          ? `Already ${lastVerifiedCard.status.toUpperCase()}`
                          : `Marked ${lastVerifiedCard.status.toUpperCase()}`}
                      </span>
                      <span className="text-emerald-800">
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

            {/* Live Attendance Feed */}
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
          MODE 2: ADMIN FACE ENROLLMENT (ASSIGN FACE TO STUDENT ID)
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

            {/* Search & Filters */}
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

            {/* Student Rows */}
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

          {/* Right: Face Capture & Assignment Panel */}
          <div className="space-y-4 lg:col-span-7">
            {selectedStudent ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                {/* Selected Student Header */}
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

                {/* Enrollment Feedback Alert */}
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

                {/* Webcam Face Enrollment Area */}
                <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
                  <video
                    ref={enrollVideoRef}
                    playsInline
                    muted
                    className="block w-full h-auto max-h-[340px] -scale-x-100 object-contain"
                  />

                  {enrollCameraActive && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-44 w-36 rounded-3xl border-2 border-dashed border-emerald-400/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.22)]" />
                    </div>
                  )}

                  {!enrollCameraActive && (
                    <div className="flex min-h-[240px] flex-col items-center justify-center p-6 text-center text-white">
                      <Camera className="mb-2.5 h-10 w-10 text-indigo-300" />
                      <p className="text-sm font-bold">Capture Student Face via Camera</p>
                      <p className="mt-1 max-w-sm text-xs text-slate-300">
                        Position {selectedStudent.name} inside the frame and capture their face
                        template, or enroll directly from an uploaded / saved photo below.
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

                {/* Action Buttons */}
                <div className="mt-4 space-y-3">
                  {enrollCameraActive && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={updatePhotoOnEnroll}
                          onChange={(e) => setUpdatePhotoOnEnroll(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        Save snapshot as student profile picture
                      </label>

                      <div className="flex items-center gap-2">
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
                      Upload Photo &amp; Assign Face
                    </button>

                    {selectedStudent.photoUrl && (
                      <button
                        type="button"
                        disabled={enrollBusy || !modelsReady}
                        onClick={() =>
                          void handleAssignFaceFromImageSrc(
                            selectedStudent.photoUrl!,
                            false
                          )
                        }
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
