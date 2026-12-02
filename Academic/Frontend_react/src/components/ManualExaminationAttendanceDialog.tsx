import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import IconButton from '@mui/material/IconButton';
import ArrowBackOutlinedIcon from '@mui/icons-material/ArrowBackOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import EventBusyOutlinedIcon from '@mui/icons-material/EventBusyOutlined';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import {
  getExaminationAttendanceSession,
  getExaminationInvigilatorsContext,
  getExaminationList,
  getExaminationTimetable,
  listExaminationLists,
  listExaminationTimetables,
  markExaminationAttendance,
  type ExaminationList,
} from '@/services/api';
import { toast } from '@/lib/toast';
import { enqueueAttendance } from '@/lib/exam-attendance-offline';

const NAVY = '#000435';

const STATUS_OPTIONS = [
  { value: 'PRESENT', label: 'Present', icon: CheckCircleOutlinedIcon, color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },
  { value: 'ABSENT', label: 'Absent', icon: CancelOutlinedIcon, color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
  { value: 'LATE', label: 'Late', icon: AccessTimeOutlinedIcon, color: '#d97706', bg: '#fffbeb', border: '#fde68a' },
  { value: 'EXCUSED', label: 'Excused', icon: EventBusyOutlinedIcon, color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
];

type StudentRow = {
  studentId: string;
  studentCode?: string | null;
  studentName: string;
  className?: string | null;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | null;
  previousStatus?: string | null;
  notes?: string | null;
};

function toDateKey(value?: string | null) {
  if (!value) return '';
  const m = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : String(value).slice(0, 10);
}

function fmtDate(value?: string) {
  if (!value) return '—';
  const k = toDateKey(value);
  const [y, m, d] = k.split('-').map(Number);
  if (!y) return k;
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function slotKey(slot: any) {
  return `${toDateKey(slot.examDate)}|${slot.sessionCode || slot.session}`;
}

function slotLabel(slot: any) {
  const raw = Array.isArray(slot?.courses) && slot.courses.length
    ? slot.courses.map((c: any) => (typeof c === 'string' ? c : c?.courseName))
    : (Array.isArray(slot?.courseNames) ? slot.courseNames : (slot?.courseName ? [slot.courseName] : []));
  const names = [...new Set((raw || []).map((n: any) => String(n || '').trim()).filter(Boolean))];
  return names.join(' & ');
}

function sessionAbbrev(name?: string | null) {
  const n = String(name || '').trim();
  const m = /^(morning|afternoon|evening)\s*session\s*(\d+)$/i.exec(n);
  if (m) return `${m[1][0].toUpperCase()}${m[2]}`;
  if (/^morning/i.test(n)) return 'M';
  if (/^afternoon/i.test(n)) return 'A';
  if (/^evening/i.test(n)) return 'E';
  return n.slice(0, 4) || 'S';
}

export default function ManualExaminationAttendanceDialog({ open, onClose, onSaved }: {
  open: boolean;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [step, setStep] = useState<'select' | 'attendance'>('select');
  const [lists, setLists] = useState<ExaminationList[]>([]);
  const [loadingLists, setLoadingLists] = useState(false);
  const [detail, setDetail] = useState<ExaminationList | null>(null);
  const [contextSessions, setContextSessions] = useState<any[]>([]);
  const [contextRooms, setContextRooms] = useState<Array<{ id: string; roomName: string; roomNumber?: string | null; capacity: number }>>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState('');

  const [academicYear, setAcademicYear] = useState('');
  const [term, setTerm] = useState('');
  const [examinationTypeId, setExaminationTypeId] = useState('');
  const [timetableId, setTimetableId] = useState('');
  const [listId, setListId] = useState('');
  const [examDate, setExamDate] = useState('');
  const [sessionKey, setSessionKey] = useState('');
  const [roomId, setRoomId] = useState('');

  const [session, setSession] = useState<Awaited<ReturnType<typeof getExaminationAttendanceSession>> | null>(null);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loadingSession, setLoadingSession] = useState(false);
  const [search, setSearch] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep('select');
    setError('');
    setDetail(null);
    setContextSessions([]);
    setContextRooms([]);
    setSession(null);
    setStudents([]);
    setAcademicYear(''); setTerm(''); setExaminationTypeId(''); setTimetableId('');
    setListId(''); setExamDate(''); setSessionKey(''); setRoomId('');
    setReason('');
    setLoadingLists(true);
    listExaminationLists()
      .then((rows) => {
        setLists(Array.isArray(rows) ? rows : []);
        const years = [...new Set((rows || []).map((r) => r.academicYear).filter(Boolean))].sort().reverse();
        if (years[0]) setAcademicYear(years[0]);
      })
      .catch((e: any) => setError(e?.response?.data?.message || e?.message || 'Failed to load examination lists'))
      .finally(() => setLoadingLists(false));
  }, [open]);

  useEffect(() => {
    if (!listId) { setDetail(null); setContextSessions([]); setContextRooms([]); return; }
    let cancelled = false;
    setLoadingDetail(true);
    setError('');
    (async () => {
      try {
        const [row, ctx] = await Promise.all([
          getExaminationList(listId),
          getExaminationInvigilatorsContext({ examinationListId: listId }).catch(() => null),
        ]);
        if (cancelled) return;
        let merged = row;
        const listTimetableId = row?.examinationTimetableId || (row as any)?.examinationTimetable?.id;
        const fallbackTimetableId = listTimetableId || timetableId || undefined;
        const typeId = row?.examinationTypeId || (row as any)?.examinationTimetable?.examinationTypeId || undefined;

        // Prefer the invigilator context: it already aggregates sessions from
        // every class timetable linked to this examination type/list.
        let resolvedSessions: any[] = Array.isArray(ctx?.selected?.sessions) ? ctx!.selected!.sessions : [];
        if (!resolvedSessions.length) {
          resolvedSessions = (row as any)?.examinationTimetable?.slots || [];
        }
        if (!resolvedSessions.length && fallbackTimetableId) {
          try {
            const tt = await getExaminationTimetable(String(fallbackTimetableId));
            if (!cancelled && tt?.slots?.length) {
              resolvedSessions = tt.slots;
              merged = {
                ...row,
                examinationTimetable: {
                  ...(row?.examinationTimetable || {}),
                  ...(tt as any),
                  id: (tt as any).id || fallbackTimetableId,
                  slots: tt.slots,
                } as any,
              };
            }
          } catch {
            // continue to the year/term/type fallback below
          }
        }
        if (!resolvedSessions.length) {
          try {
            const timetables = await listExaminationTimetables({
              academicYear: row.academicYear,
              term: row.term,
              examinationTypeId: typeId,
            });
            resolvedSessions = (timetables || []).flatMap((tt) => tt.slots || []);
          } catch {
            // warning below will guide the user
          }
        }
        if (cancelled) return;
        setDetail(merged);
        setContextSessions(resolvedSessions);
        setContextRooms(Array.isArray(ctx?.selected?.rooms) ? ctx!.selected!.rooms : []);
        const dates = [...new Set(resolvedSessions.map((s: any) => toDateKey(s.examDate)).filter(Boolean))].sort();
        setExamDate(dates[0] || '');
        setSessionKey('');
        setRoomId(merged?.rooms?.[0]?.id || ctx?.selected?.rooms?.[0]?.id || '');
      } catch (e: any) {
        if (!cancelled) setError(e?.response?.data?.message || e?.message || 'Failed to load examination list');
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    })();
    return () => { cancelled = true; };
  }, [listId, timetableId]);

  const yearOptions = useMemo(() => [...new Set(lists.map((l) => l.academicYear).filter(Boolean))].sort().reverse(), [lists]);
  const termOptions = useMemo(() => [...new Set(lists.filter((l) => !academicYear || l.academicYear === academicYear).map((l) => l.term).filter(Boolean))], [lists, academicYear]);

  const scopedByYearTerm = useMemo(() => lists.filter((l) => (!academicYear || l.academicYear === academicYear) && (!term || l.term === term)), [lists, academicYear, term]);

  const typeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of scopedByYearTerm) {
      const id = l.examinationTypeId || l.examinationTimetable?.examinationTypeId || l.examinationTimetable?.examinationType?.id;
      const name = l.examinationTimetable?.examinationType?.name || l.examinationName || l.name;
      if (id && name) map.set(id, name);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [scopedByYearTerm]);

  const timetableOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const l of scopedByYearTerm) {
      if (examinationTypeId && (l.examinationTypeId || l.examinationTimetable?.examinationTypeId) !== examinationTypeId) continue;
      const id = l.examinationTimetableId || l.examinationTimetable?.id;
      if (!id) continue;
      const label = [l.examinationTimetable?.name || l.examinationName || l.name, l.examinationTimetable?.className].filter(Boolean).join(' · ') || id;
      if (!map.has(id)) map.set(id, { id, label });
    }
    return [...map.values()];
  }, [scopedByYearTerm, examinationTypeId]);

  const listOptions = useMemo(() => scopedByYearTerm.filter((l) => {
    if (examinationTypeId && (l.examinationTypeId || l.examinationTimetable?.examinationTypeId) !== examinationTypeId) return false;
    if (timetableId && (l.examinationTimetableId || l.examinationTimetable?.id) !== timetableId) return false;
    return true;
  }), [scopedByYearTerm, examinationTypeId, timetableId]);

  useEffect(() => { setListId(''); setExamDate(''); setSessionKey(''); setRoomId(''); }, [academicYear, term, examinationTypeId, timetableId]);

  const slots = useMemo(
    () => (contextSessions.length ? contextSessions : detail?.examinationTimetable?.slots || []),
    [contextSessions, detail],
  );
  const dateOptions = useMemo(() => [...new Set(slots.map((s: any) => toDateKey(s.examDate)).filter(Boolean))].sort(), [slots]);
  const sessionOptions = useMemo(() => {
    const map = new Map<string, any>();
    for (const slot of slots) {
      if (examDate && toDateKey(slot.examDate) !== examDate) continue;
      const key = slotKey(slot);
      if (!map.has(key)) map.set(key, slot);
    }
    return [...map.entries()].map(([key, slot]) => ({
      key,
      label: `${slot.sessionName || (slot.session === 'MORNING' ? 'Morning' : 'Afternoon')} (${slot.startTime}-${slot.endTime})${slotLabel(slot) ? ` · ${slotLabel(slot)}` : ''}`,
      session: slot.session,
      sessionCode: slot.sessionCode || slot.session,
    }));
  }, [slots, examDate]);

  useEffect(() => {
    if (!examDate) return;
    if (sessionOptions.length === 1 && sessionKey !== sessionOptions[0].key) setSessionKey(sessionOptions[0].key);
    if (sessionKey && !sessionOptions.some((s) => s.key === sessionKey)) setSessionKey('');
  }, [examDate, sessionOptions, sessionKey]);

  const canContinue = !!(listId && examDate && sessionKey && roomId);

  async function openAttendance() {
    if (!canContinue) return;
    const selectedSession = sessionOptions.find((s) => s.key === sessionKey);
    setLoadingSession(true);
    setError('');
    try {
      const data = await getExaminationAttendanceSession({
        examinationListId: listId,
        roomId,
        examDate,
        session: selectedSession?.session,
        sessionCode: selectedSession?.sessionCode,
      });
      setSession(data);
      setStudents((data.students || []).map((s) => ({
        ...s,
        previousStatus: s.status,
        status: s.status || 'PRESENT',
      })));
      setSearch('');
      setSelectedIds([]);
      setStep('attendance');
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load attendance');
    } finally {
      setLoadingSession(false);
    }
  }

  function setStatus(studentId: string, status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED') {
    setStudents((prev) => prev.map((s) => s.studentId === studentId ? { ...s, status } : s));
  }

  function toggleSelected(studentId: string) {
    setSelectedIds((prev) => prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]);
  }

  function applyStatusTo(ids: string[], status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED') {
    if (!ids.length) return;
    const set = new Set(ids);
    setStudents((prev) => prev.map((s) => (set.has(s.studentId) ? { ...s, status } : s)));
  }

  async function confirmSave() {
    if (!session) return;
    if (!reason.trim()) return;
    setSaving(true);
    setError('');
    const payload = {
      examinationListId: session.examinationListId,
      roomId: session.roomId,
      examDate: session.examDate,
      session: session.session,
      sessionCode: session.sessionCode,
      manualAttendance: true,
      reason: reason.trim(),
      records: students.map((s) => ({ studentId: s.studentId, status: s.status || 'PRESENT', notes: s.notes || '' })),
      recordedAt: new Date().toISOString(),
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        enqueueAttendance(payload as any);
        toast.success('You are offline. Attendance was saved on this device and will sync automatically.');
        setConfirmOpen(false);
        setReason('');
        onSaved?.();
        return;
      }
      const saved = await markExaminationAttendance(payload as any);
      setSession(saved);
      setStudents((saved.students || []).map((s) => ({ ...s, previousStatus: s.status, status: s.status || 'PRESENT' })));
      toast.success('Manual attendance saved. Change recorded in the audit trail.');
      setConfirmOpen(false);
      setReason('');
      onSaved?.();
    } catch (e: any) {
      const isNetwork = !e?.response || e?.code === 'ERR_NETWORK' || e?.message === 'Network Error';
      if (isNetwork) {
        enqueueAttendance(payload as any);
        toast.success('Connection lost. Attendance was saved on this device and will sync automatically.');
        setConfirmOpen(false);
        setReason('');
        onSaved?.();
        return;
      }
      const msg = e?.response?.data?.message || e?.message || 'Failed to save manual attendance';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => `${s.studentName} ${s.studentCode || ''} ${s.className || ''}`.toLowerCase().includes(q));
  }, [students, search]);

  // Students to print on the signable sheet: everyone allocated to the selected
  // room (so the sheet covers every exam date/session), falling back to the
  // students expected for the current session.
  const sheetStudents = useMemo(() => {
    const room = roomId ? detail?.rooms?.find((r) => r.id === roomId) : null;
    const allocations = room?.allocations || [];
    if (!allocations.length) return students;
    const map = new Map<string, any>();
    for (const a of allocations) {
      if (!map.has(a.studentId)) {
        map.set(a.studentId, { studentId: a.studentId, studentName: a.studentName, studentCode: a.studentCode || null, className: a.className || null });
      }
    }
    return [...map.values()].sort((a, b) => String(a.className || '').localeCompare(String(b.className || '')) || String(a.studentName || '').localeCompare(String(b.studentName || '')));
  }, [detail, roomId, students]);

  function close() {
    if (saving) return;
    onClose();
  }

  function signableColumns() {
    const map = new Map<string, any>();
    for (const slot of slots) {
      const key = slotKey(slot);
      if (!map.has(key)) map.set(key, slot);
    }
    return [...map.values()].sort((a: any, b: any) =>
      toDateKey(a.examDate).localeCompare(toDateKey(b.examDate)) ||
      String(a.startTime || '').localeCompare(String(b.startTime || '')),
    );
  }

  function buildSignableSheet() {
    const cols = signableColumns();
    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 24;
    doc.setFillColor(0, 4, 53);
    doc.rect(0, 0, pageWidth, 70, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Examination Attendance Sheet', margin, 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      [session?.examinationName, session?.listCode, (session as any)?.academicYear, (session as any)?.term].filter(Boolean).join('  •  '),
      margin, 44,
    );
    doc.text(
      [session?.roomName ? `Room: ${session.roomName}` : '', cols.length ? `${cols.length} sessions` : '', sheetStudents.length ? `${sheetStudents.length} students` : ''].filter(Boolean).join('  •  '),
      margin, 57,
    );
    doc.text(new Date().toLocaleDateString(), pageWidth - margin, 57, { align: 'right' });

    const fontSize = Math.max(4.4, Math.min(7.2, 8.2 - cols.length * 0.12));
    const head = [['#', 'Student', 'Code', 'Class', ...cols.map((c: any) => `${toDateKey(c.examDate)}\n${sessionAbbrev(c.sessionName || (c.session === 'AFTERNOON' ? 'Afternoon' : 'Morning'))}`), 'Remarks']];
    const body = sheetStudents.map((s: any, i: number) => [
      i + 1,
      s.studentName,
      s.studentCode || '—',
      s.className || '—',
      ...cols.map(() => ''),
      '',
    ]);

    autoTable(doc, {
      startY: 82,
      head,
      body,
      theme: 'grid',
      styles: { fontSize, cellPadding: 2.4, valign: 'middle', overflow: 'linebreak', textColor: [30, 41, 59], minCellHeight: 18 },
      headStyles: { fillColor: [0, 4, 53], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize },
      columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 92 }, 2: { cellWidth: 48 }, 3: { cellWidth: 54 }, [4 + cols.length]: { cellWidth: 78 } },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: margin, right: margin, bottom: 46 },
      didDrawCell: (d: any) => {
        if (d.section !== 'body') return;
        if (d.column.index < 4 || d.column.index >= 4 + cols.length) return;
        const size = Math.max(4, Math.min(7.5, d.cell.height - 7, d.cell.width - 7));
        const x = d.cell.x + (d.cell.width - size) / 2;
        const y = d.cell.y + (d.cell.height - size) / 2;
        doc.setDrawColor(71, 85, 105);
        doc.setLineWidth(0.55);
        doc.rect(x, y, size, size);
      },
      didDrawPage: (d: any) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Shule+ Academic — Examination Attendance Sheet', margin, pageHeight - 14);
        doc.text(`Page ${d.pageNumber}`, pageWidth - margin, pageHeight - 14, { align: 'right' });
      },
    });

    const pageHeight = doc.internal.pageSize.getHeight();
    let y = ((doc as any).lastAutoTable?.finalY || 120) + 30;
    if (y > pageHeight - 60) { doc.addPage(); y = 60; }
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(8.5);
    doc.text('Invigilator Name & Signature: ______________________________', margin, y);
    doc.text('Examination Officer: ______________________________', pageWidth / 2 + 10, y);
    doc.text('Date: ________________', pageWidth - margin - 120, y);
    return doc;
  }

  function downloadSignableSheet() {
    if (!sheetStudents.length) return;
    const doc = buildSignableSheet();
    const safe = [session?.roomName || 'room', session?.listCode || '', (session as any)?.academicYear || '', (session as any)?.term || ''].filter(Boolean).join('-').replace(/[^a-z0-9_-]+/gi, '_');
    doc.save(`examination-attendance-sheet-${safe || 'room'}.pdf`);
  }

  function printSignableSheet() {
    if (!sheetStudents.length) return;
    const doc = buildSignableSheet();
    doc.autoPrint();
    const url = doc.output('bloburl');
    const win = window.open(url as any, '_blank');
    if (!win) doc.save('examination-attendance-sheet.pdf');
  }

  return (
    <>
      <Dialog open={open} onClose={close} fullScreen>
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: '#f8fafc' }}>
          <Box sx={{ bgcolor: NAVY, color: '#fff', px: { xs: 2, sm: 3 }, py: { xs: 1.5, sm: 2 }, flexShrink: 0 }}>
            <Stack direction="row" spacing={1.5} alignItems="flex-start">
              {step === 'attendance' ? (
                <IconButton onClick={() => setStep('select')} sx={{ color: '#fff', mt: 0.2 }} aria-label="Back to selection"><ArrowBackOutlinedIcon /></IconButton>
              ) : null}
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <Typography sx={{ fontWeight: 800, fontSize: { xs: '1.05rem', sm: '1.3rem' } }}>Manual Examination Attendance</Typography>
                  <Chip size="small" icon={<AdminPanelSettingsOutlinedIcon sx={{ fontSize: 15, color: '#fff !important' }} />} label="DOS override" sx={{ bgcolor: 'rgba(252,176,56,0.22)', color: '#fde68a', fontWeight: 700 }} />
                </Stack>
                <Typography sx={{ fontSize: { xs: '0.78rem', sm: '0.88rem' }, color: 'rgba(255,255,255,0.78)', mt: 0.5 }}>
                  {step === 'select'
                    ? 'Select the academic session and room to take or correct attendance after the exam window.'
                    : `${session?.roomName || ''} · ${fmtDate(session?.examDate)} · ${session?.sessionName || ''} (${session?.startTime}-${session?.endTime})`}
                </Typography>
              </Box>
              <IconButton onClick={close} sx={{ color: '#fff' }} aria-label="Close"><CloseIcon /></IconButton>
            </Stack>
          </Box>

          {step === 'select' ? (
            <>
              <Box sx={{ flex: 1, overflowY: 'auto', p: { xs: 1.5, sm: 3 } }}>
                <Paper elevation={0} sx={{ p: { xs: 1.75, sm: 2.5 }, border: '1px solid #e2e8f0', borderRadius: 3, bgcolor: '#fff', maxWidth: 1100, mx: 'auto' }}>
                  <Typography sx={{ fontWeight: 800, color: NAVY, mb: 0.5 }}>Session selection</Typography>
                  <Typography sx={{ fontSize: '0.82rem', color: '#64748b', mb: 2 }}>
                    Manual attendance is audited: your user ID, role, timestamp, reason and each previous status are recorded.
                  </Typography>
                  {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
                  {loadingLists ? <Box sx={{ py: 5, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : (
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' }, gap: 1.5 }}>
                      <FormControl size="small"><InputLabel>Academic Year</InputLabel>
                        <Select label="Academic Year" value={academicYear} onChange={(e) => { setAcademicYear(String(e.target.value)); setTerm(''); }}>
                          <MenuItem value="">All years</MenuItem>
                          {yearOptions.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl size="small"><InputLabel>Term</InputLabel>
                        <Select label="Term" value={term} onChange={(e) => setTerm(String(e.target.value))}>
                          <MenuItem value="">All terms</MenuItem>
                          {termOptions.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl size="small"><InputLabel>Examination Type</InputLabel>
                        <Select label="Examination Type" value={examinationTypeId} onChange={(e) => { setExaminationTypeId(String(e.target.value)); setTimetableId(''); }}>
                          <MenuItem value="">All types</MenuItem>
                          {typeOptions.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl size="small"><InputLabel>Timetable</InputLabel>
                        <Select label="Timetable" value={timetableId} onChange={(e) => setTimetableId(String(e.target.value))}>
                          <MenuItem value="">All timetables</MenuItem>
                          {timetableOptions.map((t) => <MenuItem key={t.id} value={t.id}>{t.label}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl size="small" sx={{ gridColumn: { xs: 'auto', sm: 'span 2' } }}><InputLabel>Examination List</InputLabel>
                        <Select label="Examination List" value={listId} onChange={(e) => setListId(String(e.target.value))}>
                          <MenuItem value="">Select examination list</MenuItem>
                          {listOptions.map((l) => (
                            <MenuItem key={l.id} value={l.id}>
                              {[l.listCode, l.examinationName || l.name, l.examinationTimetable?.className].filter(Boolean).join(' · ') || l.id}
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                      <FormControl size="small" disabled={!detail}><InputLabel>Date</InputLabel>
                        <Select label="Date" value={examDate} onChange={(e) => { setExamDate(String(e.target.value)); setSessionKey(''); }}>
                          <MenuItem value="">Select date</MenuItem>
                          {dateOptions.map((d) => <MenuItem key={d} value={d}>{fmtDate(d)}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl size="small" disabled={!examDate}><InputLabel>Session</InputLabel>
                        <Select label="Session" value={sessionKey} onChange={(e) => setSessionKey(String(e.target.value))}>
                          <MenuItem value="">Select session</MenuItem>
                          {sessionOptions.map((s) => <MenuItem key={s.key} value={s.key}>{s.label}</MenuItem>)}
                        </Select>
                      </FormControl>
                      <FormControl size="small" disabled={!detail}><InputLabel>Room</InputLabel>
                        <Select label="Room" value={roomId} onChange={(e) => setRoomId(String(e.target.value))}>
                          <MenuItem value="">Select room</MenuItem>
                          {(detail?.rooms?.length ? detail.rooms : contextRooms).map((r) => (
                            <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Box>
                  )}
                  {loadingDetail ? <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 2, color: '#64748b' }}><CircularProgress size={16} /><Typography sx={{ fontSize: '0.82rem' }}>Loading examination session...</Typography></Stack> : null}
                  {detail && !slots.length ? <Alert severity="warning" sx={{ mt: 2 }}>This examination list's timetable has no sessions. Add timetable sessions first.</Alert> : null}
                </Paper>
              </Box>
              <Box sx={{ px: { xs: 1.5, sm: 3 }, py: 1.5, bgcolor: '#fff', borderTop: '1px solid #e2e8f0', flexShrink: 0 }}>
                <Stack direction="row" spacing={1} justifyContent="flex-end">
                  <Button onClick={close} sx={{ textTransform: 'none' }}>Cancel</Button>
                  <Button
                    variant="contained"
                    disabled={!canContinue || loadingSession}
                    onClick={() => void openAttendance()}
                    sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, px: 3 }}
                  >
                    {loadingSession ? <CircularProgress size={18} color="inherit" /> : 'Continue to Attendance'}
                  </Button>
                </Stack>
              </Box>
            </>
          ) : (
            <>
              <Box sx={{ px: { xs: 1.5, sm: 3 }, py: 1.25, bgcolor: '#fff', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
                  <TextField
                    size="small"
                    fullWidth
                    placeholder="Search student by name or admission no."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchOutlinedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
                  />
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Button
                      variant="outlined"
                      startIcon={<PrintOutlinedIcon />}
                      onClick={printSignableSheet}
                      disabled={!sheetStudents.length}
                      sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
                    >
                      Print
                    </Button>
                    <Button
                      variant="outlined"
                      startIcon={<DownloadOutlinedIcon />}
                      onClick={downloadSignableSheet}
                      disabled={!sheetStudents.length}
                      sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
                    >
                      PDF
                    </Button>
                    <Button
                      variant="contained"
                      startIcon={<SaveOutlinedIcon />}
                      onClick={() => setConfirmOpen(true)}
                      disabled={!students.length || saving}
                      sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, px: 3, whiteSpace: 'nowrap' }}
                    >
                      Save Attendance
                    </Button>
                  </Stack>
                </Stack>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap alignItems="center" sx={{ mt: 1 }}>
                  <Button size="small" variant="outlined" onClick={() => applyStatusTo(visibleStudents.map((s) => s.studentId), 'PRESENT')} disabled={!visibleStudents.length || saving} sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#a7f3d0', color: '#047857', bgcolor: '#ecfdf5' }}>
                    Mark all Present
                  </Button>
                  <Button size="small" variant="outlined" onClick={() => applyStatusTo(visibleStudents.map((s) => s.studentId), 'ABSENT')} disabled={!visibleStudents.length || saving} sx={{ textTransform: 'none', fontWeight: 700, borderColor: '#fecaca', color: '#b91c1c', bgcolor: '#fef2f2' }}>
                    Mark all Absent
                  </Button>
                  <Box sx={{ flex: 1 }} />
                  <Checkbox
                    size="small"
                    checked={visibleStudents.length > 0 && visibleStudents.every((s) => selectedIds.includes(s.studentId))}
                    indeterminate={visibleStudents.some((s) => selectedIds.includes(s.studentId)) && !visibleStudents.every((s) => selectedIds.includes(s.studentId))}
                    onChange={(e) => setSelectedIds(e.target.checked ? visibleStudents.map((s) => s.studentId) : [])}
                    inputProps={{ 'aria-label': 'Select all visible students' }}
                  />
                  <Typography sx={{ fontSize: '0.76rem', fontWeight: 700, color: '#475569' }}>{selectedIds.length} selected</Typography>
                  {selectedIds.length ? (
                    <>
                      {STATUS_OPTIONS.map((o) => (
                        <Button key={o.value} size="small" variant="outlined" onClick={() => applyStatusTo(selectedIds, o.value as any)} disabled={saving} sx={{ textTransform: 'none', fontWeight: 700, borderColor: o.border, color: o.color, bgcolor: o.bg }}>{o.label}</Button>
                      ))}
                      <Button size="small" variant="text" onClick={() => setSelectedIds([])} disabled={saving} sx={{ textTransform: 'none', color: '#64748b' }}>Clear</Button>
                    </>
                  ) : null}
                </Stack>
              </Box>
              <Box sx={{ flex: 1, overflowY: 'auto', p: { xs: 1.25, sm: 3 } }}>
                {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
                <Alert severity="warning" sx={{ mb: 1.5, borderRadius: 2 }}>
                  You are taking attendance outside the regular invigilator window. A reason is required before saving and every change is written to the audit trail.
                </Alert>
                <Stack spacing={1}>
                  {visibleStudents.map((s, index) => {
                    const changed = s.previousStatus && s.previousStatus !== s.status;
                    return (
                      <Paper key={s.studentId} variant="outlined" sx={{ p: { xs: 1.25, sm: 1.5 }, borderRadius: 2, borderColor: changed ? '#fcd34d' : '#e2e8f0' }}>
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }} alignItems={{ sm: 'center' }}>
                          <Checkbox size="small" checked={selectedIds.includes(s.studentId)} onChange={() => toggleSelected(s.studentId)} inputProps={{ 'aria-label': `Select ${s.studentName}` }} sx={{ alignSelf: { xs: 'flex-start', sm: 'center' }, p: 0.25 }} />
                          <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                            <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                              <Typography sx={{ fontWeight: 700, color: '#0f172a' }}>{s.studentName}</Typography>
                              {changed ? <Chip size="small" label={`Was ${String(s.previousStatus).toLowerCase()}`} sx={{ bgcolor: '#fffbeb', color: '#b45309', fontWeight: 700, height: 22 }} /> : null}
                            </Stack>
                            <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>
                              {s.studentCode || 'No admission no.'}{s.className ? ` · ${s.className}` : ''} · #{index + 1}
                            </Typography>
                          </Box>
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ width: { xs: '100%', sm: 'auto' } }}>
                            {STATUS_OPTIONS.map((o) => {
                              const active = (s.status || 'PRESENT') === o.value;
                              const Icon = o.icon;
                              return (
                                <Button
                                  key={o.value}
                                  size="small"
                                  variant={active ? 'contained' : 'outlined'}
                                  startIcon={<Icon sx={{ fontSize: 17 }} />}
                                  onClick={() => setStatus(s.studentId, o.value as any)}
                                  sx={{
                                    flex: { xs: 1, sm: 'none' },
                                    textTransform: 'none',
                                    borderRadius: 2,
                                    minWidth: { xs: 0, sm: 82 },
                                    px: { xs: 0.75, sm: 1.25 },
                                    py: 0.65,
                                    fontSize: { xs: '0.72rem', sm: '0.76rem' },
                                    fontWeight: 700,
                                    color: active ? '#fff' : o.color,
                                    bgcolor: active ? o.color : o.bg,
                                    borderColor: active ? o.color : o.border,
                                    '&:hover': { bgcolor: active ? o.color : o.bg, borderColor: o.color },
                                  }}
                                >
                                  {o.label}
                                </Button>
                              );
                            })}
                          </Stack>
                        </Stack>
                      </Paper>
                    );
                  })}
                  {!visibleStudents.length ? <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', color: '#64748b', borderRadius: 2 }}>{search ? 'No students match your search.' : 'No students found for this room.'}</Paper> : null}
                </Stack>
              </Box>
              <Box sx={{ px: { xs: 1.5, sm: 3 }, py: 1.25, bgcolor: '#fff', borderTop: '1px solid #e2e8f0', flexShrink: 0 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Button onClick={() => setStep('select')} startIcon={<ArrowBackOutlinedIcon />} sx={{ textTransform: 'none', color: '#475569' }}>Change Session</Button>
                  <Box sx={{ flex: 1 }} />
                  <Typography sx={{ fontSize: '0.76rem', color: '#64748b', display: { xs: 'none', md: 'block' } }}>
                    {students.length} students · {STATUS_OPTIONS.map((o) => `${o.label}: ${students.filter((s) => (s.status || 'PRESENT') === o.value).length}`).join(' · ')}
                  </Typography>
                  <Button variant="contained" startIcon={<SaveOutlinedIcon />} onClick={() => setConfirmOpen(true)} disabled={!students.length || saving} sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, px: 3 }}>Save Attendance</Button>
                </Stack>
              </Box>
            </>
          )}
        </Box>
      </Dialog>

      <Dialog open={confirmOpen} onClose={() => { if (!saving) setConfirmOpen(false); }} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3, m: 1.5 } }}>
        <DialogTitle sx={{ fontWeight: 800, color: NAVY }}>Confirm manual attendance</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.75}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              This will save attendance for <strong>{session?.roomName}</strong> on <strong>{fmtDate(session?.examDate)}</strong> ({session?.sessionName}) outside the normal exam window. Your identity, role, timestamp and reason will be recorded.
            </Alert>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
              {STATUS_OPTIONS.map((o) => {
                const count = students.filter((s) => (s.status || 'PRESENT') === o.value).length;
                return (
                  <Stack key={o.value} direction="row" spacing={1} alignItems="center" sx={{ p: 1, border: '1px solid #e2e8f0', borderRadius: 2 }}>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: o.color }} />
                    <Typography sx={{ fontSize: '0.82rem', color: '#334155', flex: 1 }}>{o.label}</Typography>
                    <Typography sx={{ fontWeight: 800, color: NAVY }}>{count}</Typography>
                  </Stack>
                );
              })}
            </Box>
            <TextField
              label="Reason for manual attendance"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              multiline
              minRows={3}
              required
              autoFocus
              placeholder="e.g. Correcting attendance after the invigilator's device failed."
            />
            {error ? <Alert severity="error">{error}</Alert> : null}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setConfirmOpen(false)} disabled={saving} sx={{ textTransform: 'none' }}>Cancel</Button>
          <Button
            variant="contained"
            disabled={saving || !reason.trim()}
            onClick={() => void confirmSave()}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, px: 3 }}
          >
            {saving ? 'Saving...' : 'Confirm & Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
