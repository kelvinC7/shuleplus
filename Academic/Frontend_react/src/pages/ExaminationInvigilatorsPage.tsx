// @ts-nocheck - MUI9 Stack/TextField overload typing; runtime-correct
import { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  IconButton,
  InputLabel,
  Menu,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Select,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutorenewOutlinedIcon from '@mui/icons-material/AutorenewOutlined';
import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined';
import MoreVertOutlinedIcon from '@mui/icons-material/MoreVertOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import DeleteOutlineOutlinedIcon from '@mui/icons-material/DeleteOutlineOutlined';
import SwapHorizOutlinedIcon from '@mui/icons-material/SwapHorizOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import PersonSearchOutlinedIcon from '@mui/icons-material/PersonSearchOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import { toast } from '@/lib/toast';
import ExaminationRoomSummaryTab from '@/components/ExaminationRoomSummaryTab';
import {
  getExaminationInvigilatorsContext,
  generateExaminationInvigilators,
  updateExaminationInvigilatorAssignment,
  getAvailableInvigilatorTeachers,
  addExaminationInvigilatorAssignment,
  deleteExaminationInvigilatorAssignment,
  clearExaminationInvigilatorAssignments,
  getInvigilatorRegenerationContext,
  getInvigilatorRegenerationHistory,
  type ExaminationInvigilatorAssignment,
  type ExaminationInvigilatorTeacher,
  type InvigilatorRegenerationContext,
  type InvigilatorRegenerationLog,
  type InvigilatorStaffingPreview,
} from '@/services/api';

const NAVY = '#000435';
const baseWizardSteps = ['Select Examination', 'Select Teachers', 'Configure Assignment', 'Review & Generate'];

function StatCard({ label, value, icon, tone }: { label: string; value: number | string; icon: React.ReactNode; tone: string }) {
  return (
    <Paper elevation={0} sx={{ p: { xs: 1.4, sm: 1.6 }, border: '1px solid #e6eaf2', borderRadius: 2.5, bgcolor: '#fff', minWidth: 0, transition: 'transform .16s ease, box-shadow .16s ease', '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 10px 24px rgba(15,23,42,0.07)' } }}>
      <Stack direction="row" spacing={1.1} alignItems="center" sx={{ minWidth: 0 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: 1.8, bgcolor: `${tone}16`, color: tone, display: 'grid', placeItems: 'center', flexShrink: 0, '& svg': { fontSize: 19 } }}>{icon}</Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: { xs: '1.05rem', sm: '1.18rem' }, fontWeight: 800, color: NAVY, lineHeight: 1.1 }} noWrap>{value}</Typography>
          <Typography sx={{ fontSize: '0.63rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', lineHeight: 1.25 }} noWrap>{label}</Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

function toDateKey(value?: string) {
  if (!value) return '';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(value).slice(0, 10);
}

function sessionCodeOf(record: any) {
  return record?.sessionCode || record?.session || 'MORNING';
}

function sessionNameOf(record: any) {
  return record?.sessionName || (record?.session === 'AFTERNOON' ? 'Afternoon' : 'Morning');
}

function fmtDate(value?: string) {
  const k = toDateKey(value);
  if (!k) return '—';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function downloadCsv(filename: string, rows: string[][]) {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function roomStatusMeta(status: string) {
  if (status === 'COVERED') return { label: 'Covered', color: 'success' as const, severity: 'success' as const };
  if (status === 'PARTIAL') return { label: 'Partially covered', color: 'warning' as const, severity: 'warning' as const };
  if (status === 'MISSING') return { label: 'Missing invigilators', color: 'error' as const, severity: 'error' as const };
  if (status === 'COMPLETED') return { label: 'Completed', color: 'default' as const, severity: 'info' as const };
  return { label: 'No exam slots', color: 'default' as const, severity: 'info' as const };
}

function printHtml(title: string, bodyHtml: string) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(`<!doctype html><html><head><title>${title}</title><style>
    body{font-family:Arial,sans-serif;padding:24px;color:#0f172a}
    h1{font-size:20px;margin:0 0 4px} h2{font-size:15px;margin:18px 0 6px}
    .meta{color:#475569;margin-bottom:12px;font-size:13px}
    table{width:100%;border-collapse:collapse;margin-top:6px}
    th,td{border:1px solid #cbd5e1;padding:7px;font-size:12px;text-align:left}
    th{background:#f1f5f9}
    .block{page-break-inside:avoid;margin-bottom:18px}
  </style></head><body>${bodyHtml}</body></html>`);
  w.document.close(); w.focus();
  setTimeout(() => w.print(), 300);
}

function StaffingPreviewAlert({ loading, error, preview, onRetry }: {
  loading: boolean;
  error: string;
  preview: InvigilatorStaffingPreview | null;
  onRetry: () => void;
}) {
  if (loading) {
    return <Alert severity="info" icon={<CircularProgress size={16} />} sx={{ borderRadius: 2 }}>Checking timetable demand and teacher bookings...</Alert>;
  }
  if (error) {
    return (
      <Alert severity="error" action={<Button color="inherit" size="small" onClick={onRetry}>Retry</Button>} sx={{ borderRadius: 2 }}>
        Could not verify teacher availability: {error}
      </Alert>
    );
  }
  if (!preview) return null;
  if (!preview.peakRequired) {
    return <Alert severity="info" sx={{ borderRadius: 2 }}>No upcoming exam room sessions were found in this scope. Check the examination timetable before generating.</Alert>;
  }

  const limiting = preview.limitingWindow;
  if (preview.peakShortfall > 0) {
    return (
      <Alert severity="warning" sx={{ borderRadius: 2 }}>
        <b>Not enough free invigilators.</b> At {limiting?.date} {limiting?.time}, {limiting?.required} are needed but only {limiting?.available} of your {preview.selectedTeachers} selected teachers are free ({limiting?.busy} already booked). Short by {preview.peakShortfall}.
        {limiting?.rooms?.length ? <Box sx={{ mt: 0.5 }}>Affected rooms may include: {limiting.rooms.slice(0, 6).join(', ')}{limiting.rooms.length > 6 ? ` +${limiting.rooms.length - 6} more` : ''}.</Box> : null}
      </Alert>
    );
  }

  return (
    <Alert severity="success" sx={{ borderRadius: 2 }}>
      <b>Staffing capacity looks sufficient.</b> Peak demand is {preview.peakRequired}; {limiting?.available ?? preview.selectedTeachers} selected teachers are free at the busiest window
      {limiting?.busy ? ` (${limiting.busy} already booked elsewhere)` : ''}.
    </Alert>
  );
}

export default function ExaminationInvigilatorsPage() {
  const [loading, setLoading] = useState(false);
  const [lists, setLists] = useState<any[]>([]);
  const [teachers, setTeachers] = useState<ExaminationInvigilatorTeacher[]>([]);
  const [selectedListId, setSelectedListId] = useState('');
  const [selectedExamTypeId, setSelectedExamTypeId] = useState('');
  const [examTypes, setExamTypes] = useState<Array<{ id: string; name: string; academicYear: string; term: string }>>([]);
  const [typeTimetables, setTypeTimetables] = useState<any[]>([]);
  const [coverage, setCoverage] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [assignments, setAssignments] = useState<ExaminationInvigilatorAssignment[]>([]);
  const [pageTab, setPageTab] = useState<0 | 1>(0);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [wizardTypeId, setWizardTypeId] = useState('');
  const [wizardListIds, setWizardListIds] = useState<string[]>([]);
  const [wizardLists, setWizardLists] = useState<any[]>([]);
  const [wizardListsLoading, setWizardListsLoading] = useState(false);
  const [wizardRooms, setWizardRooms] = useState<any[]>([]);
  const [_wizardLoading, _setWizardLoading] = useState(false); void _wizardLoading; void _setWizardLoading;
  const [mode, setMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [rotationMode, setRotationMode] = useState<'PER_SESSION' | 'DAILY' | 'NONE'>('PER_SESSION');
  const [filterDate, setFilterDate] = useState<string>('');
  const [filterSession, setFilterSession] = useState<string>('');
  const [filterRoom, setFilterRoom] = useState<string>('');
  const [filterInvigilator, setFilterInvigilator] = useState<string>('');
  const [roomView, setRoomView] = useState<any | null>(null);
  const [defaultPerRoom, setDefaultPerRoom] = useState(1);
  const [teacherSearch, setTeacherSearch] = useState('');
  const [pickedTeacherIds, setPickedTeacherIds] = useState<string[]>([]);
  const [manualCounts, setManualCounts] = useState<Record<string, number>>({}); // roomId -> count
  const [generating, setGenerating] = useState(false);
  const [unassigned, setUnassigned] = useState<Array<{ roomName: string; date: string; session: string; sessionCode?: string; needed: number; assigned: number }>>([]);
  const [regenMode, setRegenMode] = useState(false);
  const [regenIncludeAll, setRegenIncludeAll] = useState(false);
  const [regenContext, setRegenContext] = useState<InvigilatorRegenerationContext | null>(null);
  const [regenLoading, setRegenLoading] = useState(false);
  const regenContextRequest = useRef(0);
  const [regenHistory, setRegenHistory] = useState<InvigilatorRegenerationLog[]>([]);
  const [regenHistoryLoading, setRegenHistoryLoading] = useState(false);
  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);
  const [regenHistoryOpen, setRegenHistoryOpen] = useState(false);
  const [staffingPreview, setStaffingPreview] = useState<InvigilatorStaffingPreview | null>(null);
  const [staffingPreviewKey, setStaffingPreviewKey] = useState('');
  const [staffingPreviewError, setStaffingPreviewError] = useState('');
  const [staffingPreviewErrorKey, setStaffingPreviewErrorKey] = useState('');
  const [staffingPreviewRetry, setStaffingPreviewRetry] = useState(0);
  const [actionsAnchor, setActionsAnchor] = useState<null | HTMLElement>(null);
  const listsForSelectedType = useMemo(
    () => selectedExamTypeId ? lists.filter((list) => list.examinationTypeId === selectedExamTypeId) : lists,
    [lists, selectedExamTypeId],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [editAssignment, setEditAssignment] = useState<ExaminationInvigilatorAssignment | null>(null);
  const [editTeacherId, setEditTeacherId] = useState('');
  const [editRoomId, setEditRoomId] = useState('');
  const [editSessionCode, setEditSessionCode] = useState('');
  const [editExamDate, setEditExamDate] = useState('');
  const [editAvailableTeachers, setEditAvailableTeachers] = useState<Array<{ id: string; name: string; email?: string | null }>>([]);
  const [editTeachersLoading, setEditTeachersLoading] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveAssignment, setMoveAssignment] = useState<ExaminationInvigilatorAssignment | null>(null);
  const [moveRoomId, setMoveRoomId] = useState('');
  const [moveSessionCode, setMoveSessionCode] = useState('');
  const [moveExamDate, setMoveExamDate] = useState('');
  const [moveSaving, setMoveSaving] = useState(false);
  const [addInvigOpen, setAddInvigOpen] = useState(false);
  const [addInvigCtx, setAddInvigCtx] = useState<{ examinationListId: string; roomId: string; roomName: string; examDate: string; session: 'MORNING' | 'AFTERNOON'; sessionCode: string; sessionName: string } | null>(null);
  const [availableInvigilators, setAvailableInvigilators] = useState<Array<{ id: string; name: string; email?: string | null }>>([]);
  const [addInvigTeacherId, setAddInvigTeacherId] = useState('');
  const [addInvigLoading, setAddInvigLoading] = useState(false);
  const staffingRequestKey = JSON.stringify([
    wizardStep,
    wizardTypeId,
    wizardListIds,
    pickedTeacherIds,
    defaultPerRoom,
    mode,
    mode === 'MANUAL' ? manualCounts : null,
    staffingPreviewRetry,
  ]);
  const staffingPreviewCurrent = staffingPreviewKey === staffingRequestKey ? staffingPreview : null;
  const staffingErrorCurrent = staffingPreviewErrorKey === staffingRequestKey ? staffingPreviewError : '';
  const staffingPreviewPending = wizardOpen
    && wizardStep >= 2
    && wizardListIds.length > 0
    && pickedTeacherIds.length > 0
    && !staffingPreviewCurrent
    && !staffingErrorCurrent;

  async function load(examListId?: string, examTypeId?: string) {
    setLoading(true);
    try {
      const ctx = await getExaminationInvigilatorsContext({ examinationListId: examListId || selectedListId || undefined, examinationTypeId: examTypeId ?? selectedExamTypeId ?? undefined });
      setLists(ctx.lists || []);
      setTeachers(ctx.teachers || []);
      setExamTypes(ctx.examinationTypes || []);
      setTypeTimetables((ctx as any).typeTimetables || []);
      setSelected(ctx.selected);
      setAssignments(ctx.selected?.assignments || []);
      setCoverage((ctx.selected as any)?.coverage || []);
    } catch {
      setLists([]); setTeachers([]); setExamTypes([]); setTypeTimetables([]); setSelected(null); setAssignments([]); setCoverage([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load('', ''); }, []);

  useEffect(() => {
    if (!selectedListId) { setSelected(null); setAssignments([]); return; }
    load(selectedListId, selectedExamTypeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedListId, selectedExamTypeId]);

  const stats = useMemo(() => {
    if (!selected) return null;
    const daySet = new Set((coverage || []).map((c: any) => c.examDate));
    const activeCoverage = (coverage || []).filter((c: any) => !c.completed);
    // Count only rooms that actually have an examination in that window. The
    // previous rooms × sessions cross-product counted rooms with no exam as
    // missing and inflated the unassigned statistic.
    const unassignedRooms = activeCoverage.filter((c: any) => c.status !== 'COVERED').length;
    const teacherSet = new Set(assignments.map((a) => a.teacherUserId));
    return {
      totalExaminationDays: daySet.size,
      totalExaminationRooms: (selected.rooms || []).length,
      availableTeachers: teachers.filter((t) => t.active !== false).length,
      assignedInvigilators: teacherSet.size,
      unassignedRooms,
    };
  }, [selected, assignments, teachers, coverage]);

  const grouped = useMemo(() => {
    const map = new Map<string, { date: string; sessionCode: string; sessionName: string; startTime: string; items: ExaminationInvigilatorAssignment[] }>();
    for (const a of assignments) {
      const sessionCode = sessionCodeOf(a);
      const key = `${toDateKey(a.examDate)}|${sessionCode}`;
      if (!map.has(key)) map.set(key, { date: toDateKey(a.examDate), sessionCode, sessionName: sessionNameOf(a), startTime: a.startTime || '', items: [] });
      map.get(key)!.items.push(a);
    }
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  }, [assignments]);

  const filteredGrouped = useMemo(() => grouped.filter((g) => (!filterDate || g.date === filterDate) && (!filterSession || g.sessionCode === filterSession)), [grouped, filterDate, filterSession]);
  const filterDates = useMemo(() => [...new Set([...grouped.map((g) => g.date), ...coverage.map((c: any) => c.examDate)])].sort(), [grouped, coverage]);
  const filterSessions = useMemo(() => {
    const sessions = new Map<string, { code: string; name: string; startTime: string }>();
    for (const record of [...grouped, ...coverage]) {
      const code = sessionCodeOf(record);
      if (!sessions.has(code)) sessions.set(code, { code, name: sessionNameOf(record), startTime: record.startTime || '' });
    }
    return [...sessions.values()].sort((a, b) => a.startTime.localeCompare(b.startTime) || a.name.localeCompare(b.name));
  }, [grouped, coverage]);

  const filteredCoverage = useMemo(() => coverage.filter((c: any) => (!filterDate || c.examDate === filterDate) && (!filterSession || sessionCodeOf(c) === filterSession)), [coverage, filterDate, filterSession]);
  const coverageBySlot = useMemo(() => {
    const map = new Map<string, { date: string; sessionCode: string; sessionName: string; startTime: string; endTime: string; rows: any[] }>();
    for (const c of filteredCoverage) {
      const sessionCode = sessionCodeOf(c);
      const key = `${c.examDate}|${sessionCode}`;
      if (!map.has(key)) map.set(key, { date: c.examDate, sessionCode, sessionName: sessionNameOf(c), startTime: c.startTime, endTime: c.endTime, rows: [] });
      map.get(key)!.rows.push(c);
    }
    return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.startTime.localeCompare(b.startTime));
  }, [filteredCoverage]);
  const freeTeachersBySlot = useMemo(() => {
    const m = new Map<string, any[]>();
    const active = teachers.filter((t: any) => t.active !== false);
    for (const slot of coverageBySlot) {
      const key = `${slot.date}|${slot.sessionCode}`;
      const busy = new Set(assignments.filter((a: any) => toDateKey(a.examDate) === slot.date && sessionCodeOf(a) === slot.sessionCode).map((a: any) => a.teacherUserId));
      m.set(key, active.filter((t: any) => !busy.has(t.id)));
    }
    return m;
  }, [coverageBySlot, teachers, assignments]);

  const roomSummaries = useMemo(() => {
    const map = new Map<string, any>();
    const filteredCov = coverage.filter((c: any) => (!filterDate || c.examDate === filterDate) && (!filterSession || sessionCodeOf(c) === filterSession));
    for (const c of filteredCov) {
      if (!map.has(c.roomId)) map.set(c.roomId, { roomId: c.roomId, roomName: c.roomName, roomNumber: c.roomNumber || '', classAssigned: new Set<string>(), classWithExamSlots: new Set<string>(), invigilators: new Set<string>(), totalSlots: 0, coveredSlots: 0, completedSlots: 0, missingDates: new Set<string>(), details: [] });
      const r = map.get(c.roomId);
      (c.classNames || []).forEach((n: string) => { r.classAssigned.add(n); r.classWithExamSlots.add(n); });
      r.totalSlots += 1;
      if (c.completed) {
        r.completedSlots += 1;
      } else if (c.status === 'COVERED') {
        r.coveredSlots += 1;
      } else {
        r.missingDates.add(`${c.examDate} ${sessionNameOf(c)}`);
      }
      (c.invigilators || []).forEach((i: any) => r.invigilators.add(i.teacherName));
      r.details.push(c);
    }
    // also include rooms from selected.rooms that may have no coverage rows in filter
    for (const room of (selected?.rooms || [])) {
      if (!map.has(room.id)) map.set(room.id, { roomId: room.id, roomName: room.roomName, roomNumber: room.roomNumber || '', classAssigned: new Set<string>(), classWithExamSlots: new Set<string>(), invigilators: new Set<string>(), totalSlots: 0, coveredSlots: 0, completedSlots: 0, missingDates: new Set<string>(), details: [] });
    }
    let rows = [...map.values()].map((r) => {
      const activeSlots = r.totalSlots - r.completedSlots;
      const status = r.totalSlots === 0
        ? 'NO_EXAM_SLOTS'
        : activeSlots === 0
          ? 'COMPLETED'
          : r.coveredSlots >= activeSlots
            ? 'COVERED'
            : r.coveredSlots === 0
              ? 'MISSING'
              : 'PARTIAL';
      return {
        ...r,
        classAssigned: [...r.classAssigned].sort(),
        classWithExamSlots: [...r.classWithExamSlots].sort(),
        invigilators: [...r.invigilators].sort(),
        missingDates: [...r.missingDates].sort(),
        status,
      };
    });
    if (filterRoom) rows = rows.filter((r) => r.roomName.toLowerCase().includes(filterRoom.toLowerCase()) || String(r.roomNumber || '').toLowerCase().includes(filterRoom.toLowerCase()));
    if (filterInvigilator) rows = rows.filter((r) => r.invigilators.some((n: string) => n.toLowerCase().includes(filterInvigilator.toLowerCase())));
    rows.sort((a,b)=>a.roomName.localeCompare(b.roomName));
    return rows;
  }, [coverage, selected, filterDate, filterSession, filterRoom, filterInvigilator]);

  async function loadWizardLists(typeId: string) {
    setWizardListsLoading(true);
    try {
      const ctx = await getExaminationInvigilatorsContext({ examinationTypeId: typeId || undefined, includeTeachers: false });
      // Invigilation only exists where the list has rooms, so lists without
      // rooms are not offered for generation/regeneration.
      const withRooms = (ctx.lists || []).filter((l: any) => (Number(l.roomCount) || 0) > 0);
      setWizardLists(withRooms);
      return withRooms;
    } catch {
      setWizardLists([]);
      return [];
    } finally {
      setWizardListsLoading(false);
    }
  }

  async function loadWizardRooms(listId: string) {
    if (!listId) { setWizardRooms([]); return; }
    try {
      const ctx = await getExaminationInvigilatorsContext({ examinationListId: listId, includeTeachers: false });
      setWizardRooms(ctx.selected?.rooms || (ctx.lists || []).find((l: any) => l.id === listId)?.rooms || []);
    } catch {
      setWizardRooms([]);
    }
  }

  useEffect(() => {
    if (!wizardOpen) return;
    if (wizardListIds.length === 1) {
      void loadWizardRooms(wizardListIds[0]);
    } else {
      setWizardRooms([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardOpen, wizardListIds]);

  useEffect(() => {
    if (!wizardOpen || !regenMode) return;
    if (!wizardListIds.length) {
      setRegenContext(null);
      setPickedTeacherIds([]);
      return;
    }
    // Scope changes (type/lists/include-all) reload the teacher context and
    // reset the picks. Step navigation must NOT reload it: doing so silently
    // re-checked every previously selected teacher after the user unchecked
    // someone, so regeneration used teachers that were not selected.
    void loadRegenContext(wizardTypeId, wizardListIds, regenIncludeAll);
    return () => { regenContextRequest.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardOpen, regenMode, wizardTypeId, wizardListIds.join(','), regenIncludeAll]);

  useEffect(() => {
    if (!wizardOpen || wizardStep < 2 || !wizardListIds.length || !pickedTeacherIds.length) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const ctx = await getInvigilatorRegenerationContext({
          examinationTypeId: wizardTypeId || undefined,
          examinationListIds: wizardListIds,
          includeAllTeachers: regenMode && regenIncludeAll,
          selectedTeacherIds: pickedTeacherIds,
          defaultPerRoom,
          mode,
          manualRoomCounts: mode === 'MANUAL' ? manualCounts : undefined,
          ignoreOtherListBookings: regenMode,
        });
        if (!cancelled) {
          setStaffingPreview(ctx.stats.staffing || null);
          setStaffingPreviewKey(staffingRequestKey);
        }
      } catch (error: unknown) {
        if (!cancelled) {
          setStaffingPreviewError(error instanceof Error ? error.message : 'Availability check failed');
          setStaffingPreviewErrorKey(staffingRequestKey);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [wizardOpen, wizardStep, wizardTypeId, wizardListIds, pickedTeacherIds, defaultPerRoom, mode, manualCounts, staffingPreviewRetry, staffingRequestKey]);

  async function loadRegenContext(typeId: string, listIds: string[], includeAll: boolean) {
    if (!listIds.length) { setRegenContext(null); setPickedTeacherIds([]); return; }
    const requestId = ++regenContextRequest.current;
    setRegenLoading(true);
    setRegenContext(null);
    setPickedTeacherIds([]);
    try {
      const ctx = await getInvigilatorRegenerationContext({ examinationTypeId: typeId || undefined, examinationListIds: listIds.length ? listIds : undefined, includeAllTeachers: includeAll });
      if (requestId === regenContextRequest.current) {
        setRegenContext(ctx);
        const prev = new Set(ctx.previouslySelectedTeacherIds || []);
        const base = includeAll ? ctx.teachers.map((t) => t.id) : ctx.teachers.filter((t) => prev.has(t.id)).map((t) => t.id);
        setPickedTeacherIds(base);
      }
    } catch (e: any) {
      if (requestId === regenContextRequest.current) {
        setRegenContext(null);
        setPickedTeacherIds([]);
        toast.error(e?.response?.data?.message || e?.message || 'Failed to load regeneration context');
      }
    } finally {
      if (requestId === regenContextRequest.current) setRegenLoading(false);
    }
  }

  async function openWizard(regenerate = false) {
    setWizardOpen(true);
    setWizardStep(0);
    setMode('AUTO');
    setDefaultPerRoom(1);
    setPickedTeacherIds([]);
    setTeacherSearch('');
    setUnassigned([]);
    setStaffingPreview(null);
    setStaffingPreviewKey('');
    setStaffingPreviewError('');
    setStaffingPreviewErrorKey('');
    setStaffingPreviewRetry(0);
    setRegenMode(regenerate);
    setRegenIncludeAll(false);
    setRegenContext(null);
    setRegenLoading(false);
    setRegenConfirmOpen(false);
    const initialType = selectedExamTypeId || selected?.examinationTypeId || '';
    const initialLists = selectedListId ? [selectedListId] : [];
    setWizardTypeId(initialType);
    setWizardListIds([]);
    const counts: Record<string, number> = {};
    for (const r of selected?.rooms || []) counts[r.id] = 1;
    setManualCounts(counts);
    const lists = await loadWizardLists(initialType);
    const kept = initialLists.filter((id) => lists.some((l) => l.id === id));
    // When the selected examination scope has exactly one list with rooms,
    // pre-select it. With several lists, let the user pick explicitly.
    setWizardListIds(kept.length ? kept : lists.length === 1 ? [lists[0].id] : []);
  }

  async function openRegenerationHistory() {
    setRegenHistoryOpen(true);
    setRegenHistoryLoading(true);
    try {
      setRegenHistory(await getInvigilatorRegenerationHistory({ examinationTypeId: selectedExamTypeId || undefined, examinationListId: selectedListId || undefined }));
    } catch {
      setRegenHistory([]);
    } finally {
      setRegenHistoryLoading(false);
    }
  }

  function toggleWizardList(id: string) {
    setWizardListIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  async function handleWizardTypeChange(typeId: string) {
    setWizardTypeId(typeId);
    setWizardListIds([]);
    const lists = await loadWizardLists(typeId);
    // One list in the chosen type: update that one only. Many: multi-select.
    if (lists.length === 1) setWizardListIds([lists[0].id]);
  }

  const wizardSelectedLists = useMemo(() => wizardLists.filter((l) => wizardListIds.includes(l.id)), [wizardLists, wizardListIds]);

  const wizardScopeStats = useMemo(() => {
    const rooms = wizardSelectedLists.reduce((n, l) => n + (Number(l.roomCount) || 0), 0);
    const students = wizardSelectedLists.reduce((n, l) => n + (Number(l.studentCount) || 0), 0);
    return { lists: wizardSelectedLists.length, rooms, students };
  }, [wizardSelectedLists]);

  const wizardSingleListId = wizardListIds.length === 1 ? wizardListIds[0] : '';
  const wizardManualEnabled = wizardListIds.length === 1;
  const steps = regenMode ? ['Select Examination', 'Select Teachers', 'Configure Assignment', 'Review & Regenerate'] : baseWizardSteps;

  const filteredTeachers = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    let base: any[] = [];
    if (regenMode) {
      base = regenContext
        ? regenIncludeAll ? regenContext.teachers : regenContext.teachers.filter((t) => t.previouslySelected)
        : [];
    } else {
      base = teachers.filter((t) => t.active !== false);
    }
    if (!q) return base;
    return base.filter((t) => `${t.name} ${t.email || ''} ${((t as any).roles || []).join(' ')}`.toLowerCase().includes(q));
  }, [teachers, teacherSearch, regenMode, regenContext, regenIncludeAll]);

  const canNext = useMemo(() => {
    if (wizardStep === 0) return wizardListIds.length > 0;
    if (wizardStep === 1) return pickedTeacherIds.length > 0;
    if (wizardStep === 2) return defaultPerRoom >= 1;
    return pickedTeacherIds.length > 0 && wizardListIds.length > 0;
  }, [wizardStep, wizardListIds, pickedTeacherIds, defaultPerRoom]);

  async function submitGenerate() {
    if (!wizardListIds.length) return;
    setGenerating(true);
    try {
      const manual = mode === 'MANUAL' && wizardSingleListId && wizardRooms.length ? {
        rooms: wizardRooms.map((r: any) => ({ roomId: r.id, defaultCount: Math.max(1, manualCounts[r.id] || defaultPerRoom) })),
      } : undefined;
      const effectiveMode = mode === 'MANUAL' && !manual ? 'AUTO' : mode;
      const res = await generateExaminationInvigilators({
        examinationListIds: wizardListIds,
        examinationTypeId: wizardTypeId || undefined,
        teacherIds: pickedTeacherIds,
        mode: effectiveMode,
        rotationMode,
        defaultPerRoom,
        manual,
        replaceExisting: true,
        ignoreOtherListBookings: regenMode,
      });
      setAssignments(res.assignments || []);
      setUnassigned(res.unassigned || []);
      setWizardOpen(false);
      const failures = res.failures || [];
      const skipped = res.skippedCompletedSessions || 0;
      toast.success(`Invigilator assignments generated (${res.created})${res.generatedLists ? ` across ${res.generatedLists} lists` : ''}${skipped ? ` · ${skipped} completed session${skipped === 1 ? '' : 's'} preserved` : ''}`);
      if (skipped && !res.created) {
        toast.info('All selected sessions are already completed. Completed assignments were preserved.');
      }
      if (failures.length) {
        toast.warning(`${failures.length} list${failures.length === 1 ? '' : 's'} could not be generated`, failures.slice(0, 3).map((f) => f.message).join('; '));
      }
      if (res.unassigned?.length) {
        const samples = res.unassigned.slice(0, 4).map((u) => {
          const availability = typeof u.available === 'number' ? ` · ${u.available} free, ${u.busy ?? 0} busy` : '';
          return `${u.roomName} · ${u.date} ${u.session} (${u.assigned}/${u.needed}${availability})`;
        }).join('; ');
        toast.warning(`${res.unassigned.length} room session${res.unassigned.length === 1 ? '' : 's'} left unstaffed`, samples);
      }
      const shortfall = res.capacity?.shortfall || 0;
      if (shortfall > 0 && !res.unassigned?.length) {
        toast.warning(
          'Not enough invigilators at peak demand',
          `${res.capacity?.peakRooms || shortfall} invigilators are needed in the busiest session but only ${res.capacity?.availableTeachers ?? pickedTeacherIds.length} are selected. ${shortfall} room${shortfall === 1 ? '' : 's'} may stay unassigned — add more teachers or reduce invigilators per room.`,
        );
      }
      const refreshListId = wizardListIds[0] || selectedListId;
      if (wizardListIds[0] && wizardListIds[0] !== selectedListId) setSelectedListId(wizardListIds[0]);
      if (wizardTypeId && wizardTypeId !== selectedExamTypeId) setSelectedExamTypeId(wizardTypeId);
      await load(refreshListId, wizardTypeId || '');
    } catch {
      // toast handled by api
    } finally {
      setGenerating(false);
    }
  }

  async function handleClear() {
    const scopeLabel = selectedListId ? 'this examination list' : selectedExamTypeId ? 'all lists in this examination type' : '';
    if (!scopeLabel) return;
    if (!window.confirm(`Clear all invigilator assignments for ${scopeLabel}? This cannot be undone.`)) return;
    try {
      const res = await clearExaminationInvigilatorAssignments({ examinationListId: selectedListId || undefined, examinationTypeId: !selectedListId ? selectedExamTypeId || undefined : undefined });
      toast.success(`Cleared ${res.deleted} assignment(s)`);
      await load(selectedListId, selectedExamTypeId);
    } catch { /* handled */ }
  }

  async function openEdit(a: ExaminationInvigilatorAssignment) {
    setEditAssignment(a);
    setEditTeacherId(a.teacherUserId);
    setEditRoomId(a.roomId);
    setEditSessionCode(a.sessionCode || a.session || '');
    setEditExamDate(toDateKey(a.examDate));
    setEditOpen(true);
    setEditTeachersLoading(true);
    try {
      const rows = await getAvailableInvigilatorTeachers({
        examinationListId: a.examinationListId,
        examDate: toDateKey(a.examDate),
        session: a.session,
        sessionCode: a.sessionCode || a.session,
      });
      const current = { id: a.teacherUserId, name: a.teacherName, email: a.teacherEmail || null };
      const merged = rows.some((r) => r.id === current.id) ? rows : [current, ...rows];
      setEditAvailableTeachers(merged);
    } catch {
      setEditAvailableTeachers([{ id: a.teacherUserId, name: a.teacherName, email: a.teacherEmail || null }]);
    } finally {
      setEditTeachersLoading(false);
    }
  }

  async function saveReplacement(nextTeacherId?: string) {
    if (!editAssignment) return;
    const teacherId = nextTeacherId || editTeacherId;
    if (!teacherId) return;
    setEditSaving(true);
    try {
      await updateExaminationInvigilatorAssignment(editAssignment.id, {
        teacherUserId: teacherId,
        roomId: editRoomId || undefined,
        sessionCode: editSessionCode || undefined,
        examDate: editExamDate || undefined,
      });
      toast.success('Invigilator updated');
      setEditOpen(false);
      setEditAssignment(null);
      setEditTeacherId('');
      setEditRoomId('');
      setEditSessionCode('');
      setEditExamDate('');
      setEditAvailableTeachers([]);
      await load(selectedListId, selectedExamTypeId);
    } catch {
      // handled
    } finally {
      setEditSaving(false);
    }
  }

  function openMoveInvigilator(a: ExaminationInvigilatorAssignment) {
    setMoveAssignment(a);
    setMoveRoomId(a.roomId);
    setMoveSessionCode(a.sessionCode || a.session || '');
    setMoveExamDate(toDateKey(a.examDate));
    setMoveOpen(true);
  }

  async function submitMoveInvigilator() {
    if (!moveAssignment || !moveRoomId) return;
    const sameRoom = moveRoomId === moveAssignment.roomId;
    const sameSession = (moveSessionCode || moveAssignment.sessionCode || moveAssignment.session) === (moveAssignment.sessionCode || moveAssignment.session)
      && toDateKey(moveExamDate || moveAssignment.examDate) === toDateKey(moveAssignment.examDate);
    if (sameRoom && sameSession) { setMoveOpen(false); return; }
    setMoveSaving(true);
    try {
      await updateExaminationInvigilatorAssignment(moveAssignment.id, {
        roomId: moveRoomId,
        sessionCode: moveSessionCode || undefined,
        examDate: moveExamDate || undefined,
      });
      toast.success('Invigilator moved successfully');
      setMoveOpen(false);
      setMoveAssignment(null);
      setMoveRoomId('');
      setMoveSessionCode('');
      setMoveExamDate('');
      await load(selectedListId, selectedExamTypeId);
    } catch {
      // handled
    } finally {
      setMoveSaving(false);
    }
  }

  async function handleDeleteInvigilator(a: ExaminationInvigilatorAssignment) {
    if (!window.confirm(`Delete ${a.teacherName} from ${a.roomName} (${toDateKey(a.examDate)} ${sessionNameOf(a)})?`)) return;
    try {
      await deleteExaminationInvigilatorAssignment(a.id);
      toast.success('Invigilator removed');
      await load(selectedListId, selectedExamTypeId);
    } catch {
      // handled
    }
  }

  async function openAddInvigilator(ctx: { examinationListId: string; roomId: string; roomName: string; examDate: string; session: 'MORNING' | 'AFTERNOON'; sessionCode: string; sessionName: string }) {
    setAddInvigCtx(ctx);
    setAddInvigTeacherId('');
    setAddInvigOpen(true);
    setAddInvigLoading(true);
    try {
      const rows = await getAvailableInvigilatorTeachers({ examinationListId: ctx.examinationListId, examDate: ctx.examDate, session: ctx.session, sessionCode: ctx.sessionCode });
      setAvailableInvigilators(rows);
    } catch {
      setAvailableInvigilators([]);
    } finally {
      setAddInvigLoading(false);
    }
  }

  async function submitAddInvigilator() {
    if (!addInvigCtx || !addInvigTeacherId) return;
    setAddInvigLoading(true);
    try {
      await addExaminationInvigilatorAssignment({ ...addInvigCtx, teacherUserId: addInvigTeacherId });
      toast.success('Invigilator added');
      setAddInvigOpen(false);
      setAddInvigCtx(null);
      setAddInvigTeacherId('');
      await load(selectedListId, selectedExamTypeId);
    } catch {
      // handled
    } finally {
      setAddInvigLoading(false);
    }
  }

  function exportAssignments() {
    if (!selected) return;
    const rows: string[][] = [['Date', 'Session', 'Room', 'Invigilator', 'Email', 'Type', 'Status']];
    for (const a of assignments) {
      rows.push([toDateKey(a.examDate), sessionNameOf(a), a.roomName, a.teacherName, a.teacherEmail || '', a.assignmentType, a.status]);
    }
    downloadCsv(`invigilators-${selected.list.listCode || selected.list.id}.csv`, rows);
  }

  function printAssignments() {
    if (!selected) return;
    const blocks = grouped.map((g) => {
      const byRoom = new Map<string, ExaminationInvigilatorAssignment[]>();
      for (const a of g.items) {
        const k = a.roomName;
        if (!byRoom.has(k)) byRoom.set(k, []);
        byRoom.get(k)!.push(a);
      }
      const rows = [...byRoom.entries()].map(([room, items]) => `<tr><td>${room}</td><td>${items.map((i) => i.teacherName).join(', ') || '—'}</td><td>${items[0]?.status || ''}</td></tr>`).join('');
      return `<div class="block"><h2>${fmtDate(g.date)} · ${g.sessionName}</h2><table><thead><tr><th>Room</th><th>Invigilator(s)</th><th>Status</th></tr></thead><tbody>${rows || '<tr><td colspan="3">No assignments</td></tr>'}</tbody></table></div>`;
    }).join('');
    printHtml('Invigilator Assignments', `<h1>Invigilator Assignments</h1><div class="meta"><b>${selected.list.examinationName || 'Examination'}</b> · Exam: ${selected.list.examinationCode || '—'} · List: ${selected.list.listCode || '—'} · ${selected.list.academicYear} ${selected.list.term}</div>${blocks || '<p>No assignments generated.</p>'}`);
  }

  function buildRoomOverviewAllDates() {
    const map = new Map<string, any>();
    for (const c of coverage) {
      if (!map.has(c.roomId)) map.set(c.roomId, { roomId: c.roomId, roomName: c.roomName, roomNumber: c.roomNumber || '', classAssigned: new Set<string>(), classWithExamSlots: new Set<string>(), invigilators: new Set<string>(), totalSlots: 0, coveredSlots: 0, missingDates: new Set<string>(), details: [] });
      const r = map.get(c.roomId);
      (c.classNames || []).forEach((n: string) => { r.classAssigned.add(n); r.classWithExamSlots.add(n); });
      r.totalSlots += 1;
      if (c.status === 'COVERED') r.coveredSlots += 1; else r.missingDates.add(`${c.examDate} ${sessionNameOf(c)}`);
      (c.invigilators || []).forEach((i: any) => r.invigilators.add(i.teacherName));
      r.details.push(c);
    }
    for (const room of (selected?.rooms || [])) {
      if (!map.has(room.id)) map.set(room.id, { roomId: room.id, roomName: room.roomName, roomNumber: room.roomNumber || '', classAssigned: new Set<string>(), classWithExamSlots: new Set<string>(), invigilators: new Set<string>(), totalSlots: 0, coveredSlots: 0, missingDates: new Set<string>(), details: [] });
    }
    let rows = [...map.values()].map((r) => {
      const status = r.totalSlots === 0 ? 'NO_EXAM_SLOTS' : r.coveredSlots === r.totalSlots ? 'COVERED' : r.coveredSlots === 0 ? 'MISSING' : 'PARTIAL';
      return { ...r, classAssigned: [...r.classAssigned].sort(), classWithExamSlots: [...r.classWithExamSlots].sort(), invigilators: [...r.invigilators].sort(), missingDates: [...r.missingDates].sort(), status };
    });
    if (filterRoom) rows = rows.filter((r) => r.roomName.toLowerCase().includes(filterRoom.toLowerCase()) || String(r.roomNumber || '').toLowerCase().includes(filterRoom.toLowerCase()));
    if (filterInvigilator) rows = rows.filter((r) => r.invigilators.some((n: string) => n.toLowerCase().includes(filterInvigilator.toLowerCase())));
    rows.sort((a,b)=>a.roomName.localeCompare(b.roomName));
    return rows;
  }

  async function downloadInvigilatorPdf() {
    if (!selected) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 36;
    const navy: [number,number,number] = [0,4,53];
    const amber: [number,number,number] = [252,176,56];
    doc.setFillColor(...navy); doc.rect(0,0,pageWidth,64,'F'); doc.setFillColor(...amber); doc.rect(0,64,pageWidth,3,'F');
    doc.setTextColor(255,255,255); doc.setFont('helvetica','bold'); doc.setFontSize(14);
    doc.text('Examination Invigilator Room Overview', margin, 28);
    doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(226,232,240);
    doc.text(`${selected.list.examinationName || 'Examination'} • ${selected.list.examinationCode || ''} / ${selected.list.listCode || ''} • ${selected.list.academicYear} ${selected.list.term}`, margin, 46);
    const rows = roomSummaries.map((r: any) => [r.roomName + (r.roomNumber ? ` (${r.roomNumber})` : ''), (r.classAssigned||[]).join(', ') || '—', (r.classWithExamSlots||[]).join(', ') || '—', String(r.invigilators?.length||0), r.status === 'COVERED' ? 'Covered (all dates)' : r.status === 'PARTIAL' ? 'Missing some dates' : r.status === 'MISSING' ? 'Missing invigilators' : 'No exam slots']);
    autoTable(doc, { startY: 84, head: [['Room','Class assigned','Class with exam slots','Invigilators','Coverage status']], body: rows.length ? rows : [['—','—','—','0','No data']], styles: { fontSize: 8.5, cellPadding: 5 }, headStyles: { fillColor: navy, textColor: [255,255,255] }, alternateRowStyles: { fillColor: [248,250,252] }, margin: { left: margin, right: margin } });
    const py = doc.internal.pageSize.getHeight() - 24;
    doc.setFontSize(8); doc.setTextColor(100,116,139); doc.text('Generated by Shule+', margin, py);
    doc.save(`invigilator-overview-${selected.list.listCode || selected.list.id}.pdf`);
  }

  async function downloadRoomOverviewAllDatesPdf() {
    if (!selected) return;
    const rooms = buildRoomOverviewAllDates();
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 36;
    const navy: [number,number,number] = [0,4,53];
    const amber: [number,number,number] = [252,176,56];

    const drawHeader = () => {
      doc.setFillColor(...navy);
      doc.rect(0, 0, pageWidth, 72, 'F');
      doc.setFillColor(...amber);
      doc.rect(0, 72, pageWidth, 4, 'F');
      doc.setTextColor(255,255,255);
      doc.setFont('helvetica','bold'); doc.setFontSize(15);
      doc.text('Room Invigilation Overview', margin, 28);
      doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(226,232,240);
      doc.text(`${selected.list.examinationName || 'Examination'} • ${selected.list.examinationCode || ''} / ${selected.list.listCode || ''} • ${selected.list.academicYear} ${selected.list.term}`, margin, 46);
      doc.text('All exam dates, sessions, classes and invigilators until examination ends', margin, 59);
    };

    drawHeader();
    let y = 90;
    for (const r of rooms) {
      const details = [...(r.details || [])].sort((a:any,b:any)=>String(a.examDate).localeCompare(String(b.examDate))||String(a.startTime||'').localeCompare(String(b.startTime||'')));
      if (y > doc.internal.pageSize.getHeight() - 140) { doc.addPage(); drawHeader(); y = 90; }
      doc.setFillColor(248,250,252);
      doc.roundedRect(margin, y, pageWidth - margin * 2, 34, 6, 6, 'F');
      doc.setTextColor(...navy); doc.setFont('helvetica','bold'); doc.setFontSize(10);
      doc.text(`${r.roomName}${r.roomNumber ? ` (${r.roomNumber})` : ''}`, margin + 10, y + 14);
      doc.setFont('helvetica','normal'); doc.setFontSize(8); doc.setTextColor(71,85,105);
      const statusLabel = r.status === 'COVERED' ? 'Covered (all dates)' : r.status === 'PARTIAL' ? 'Missing some dates' : r.status === 'MISSING' ? 'Missing invigilators' : 'No exam slots';
      doc.text(`Classes: ${(r.classAssigned||[]).join(', ') || '—'}  |  Status: ${statusLabel}`, margin + 10, y + 26);
      y += 42;

      const body = details.length ? details.map((d: any) => [
        fmtDate(d.examDate),
        sessionNameOf(d),
        `${d.startTime || ''} - ${d.endTime || ''}`,
        (d.classNames || []).join(', ') || '—',
        (d.invigilators || []).map((x:any)=>x.teacherName).join(', ') || 'Missing',
        d.status === 'COVERED' ? 'Covered' : 'Missing',
      ]) : [['—', '—', '—', '—', 'No exam slots in scope', '—']];
      autoTable(doc, {
        startY: y,
        head: [['Date','Session','Time','Classes with Exam','Invigilator(s)','Status']],
        body,
        styles: { fontSize: 8, cellPadding: 4, overflow: 'linebreak' },
        headStyles: { fillColor: navy, textColor: [255,255,255] },
        alternateRowStyles: { fillColor: [248,250,252] },
        margin: { left: margin, right: margin },
        didDrawPage: () => { drawHeader(); },
      });
      y = (doc as any).lastAutoTable.finalY + 16;
    }

    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      const py = doc.internal.pageSize.getHeight() - 20;
      doc.setFontSize(8); doc.setTextColor(100,116,139);
      doc.text('Generated by Shule+', margin, py);
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, py, { align: 'right' });
    }
    doc.save(`room-invigilation-all-dates-${selected.list.listCode || selected.list.id}.pdf`);
  }

  async function downloadSingleRoomAllDatesPdf(room: any) {
    if (!selected || !room) return;
    const details = [...(room.details || [])].sort((a:any,b:any)=>String(a.examDate).localeCompare(String(b.examDate))||String(a.startTime||'').localeCompare(String(b.startTime||'')));
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 36;
    const navy: [number,number,number] = [0,4,53];
    const amber: [number,number,number] = [252,176,56];
    const statusLabel = room.status === 'COVERED' ? 'Covered (all dates)' : room.status === 'PARTIAL' ? 'Missing some dates' : room.status === 'MISSING' ? 'Missing invigilators' : 'No exam slots';

    const drawHeader = () => {
      doc.setFillColor(...navy);
      doc.rect(0, 0, pageWidth, 78, 'F');
      doc.setFillColor(...amber);
      doc.rect(0, 78, pageWidth, 4, 'F');
      doc.setTextColor(255,255,255);
      doc.setFont('helvetica','bold'); doc.setFontSize(16);
      doc.text(`${room.roomName}${room.roomNumber ? ` (${room.roomNumber})` : ''} — Invigilation Schedule`, margin, 28);
      doc.setFont('helvetica','normal'); doc.setFontSize(9); doc.setTextColor(226,232,240);
      doc.text(`${selected.list.examinationName || 'Examination'} • ${selected.list.examinationCode || ''} / ${selected.list.listCode || ''} • ${selected.list.academicYear} ${selected.list.term}`, margin, 46);
      doc.text(`All exam dates until examination ends • Status: ${statusLabel}`, margin, 60);
    };

    drawHeader();

    doc.setFillColor(248,250,252);
    doc.roundedRect(margin, 94, pageWidth - margin * 2, 42, 6, 6, 'F');
    doc.setTextColor(...navy); doc.setFont('helvetica','bold'); doc.setFontSize(9);
    doc.text('Allocated classes', margin + 10, 110);
    doc.setFont('helvetica','normal'); doc.setTextColor(51,65,85); doc.setFontSize(8.5);
    const cls = (room.classAssigned || []).join(', ') || '—';
    doc.text(doc.splitTextToSize(cls, pageWidth - margin * 2 - 20), margin + 10, 123);

    autoTable(doc, {
      startY: 148,
      head: [['Date','Session','Time','Classes with Exam','Invigilator(s)','Status']],
      body: details.length ? details.map((d:any) => [
        fmtDate(d.examDate),
        sessionNameOf(d),
        `${d.startTime || ''} - ${d.endTime || ''}`,
        (d.classNames || []).join(', ') || '—',
        (d.invigilators || []).map((x:any)=>x.teacherName).join(', ') || 'Missing',
        d.status === 'COVERED' ? 'Covered' : 'Missing',
      ]) : [['—','—','—','—','No exam slots in scope','—']],
      styles: { fontSize: 8.5, cellPadding: 5, overflow: 'linebreak' },
      headStyles: { fillColor: navy, textColor: [255,255,255] },
      alternateRowStyles: { fillColor: [248,250,252] },
      margin: { left: margin, right: margin },
      didDrawPage: () => { drawHeader(); },
    });

    const pageCount = doc.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      const py = doc.internal.pageSize.getHeight() - 20;
      doc.setFontSize(8); doc.setTextColor(100,116,139);
      doc.text('Generated by Shule+', margin, py);
      doc.text(`Page ${i} of ${pageCount}`, pageWidth - margin, py, { align: 'right' });
    }
    const safeName = String(room.roomName || 'room').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase();
    doc.save(`invigilation-${safeName}-${selected.list.listCode || selected.list.id}.pdf`);
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden', background: 'linear-gradient(135deg, #ffffff 0%, #f5f7ff 100%)' }}>
        <Box sx={{ px: { xs: 2, md: 2.5 }, py: { xs: 1.75, md: 2 }, display: 'flex', flexDirection: { xs: 'column', lg: 'row' }, gap: 1.75, alignItems: { lg: 'center' }, justifyContent: 'space-between' }}>
          <Stack direction="row" spacing={1.4} alignItems="center" sx={{ minWidth: 0 }}>
            <Box sx={{ width: 44, height: 44, borderRadius: 2.25, background: `linear-gradient(135deg, ${NAVY}, #233a8f)`, color: '#fff', display: 'grid', placeItems: 'center', flexShrink: 0, boxShadow: '0 8px 20px rgba(0,4,53,0.2)', '& svg': { fontSize: 24 } }}>
              <GroupsOutlinedIcon />
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                <Typography sx={{ fontSize: { xs: '1.2rem', md: '1.35rem' }, fontWeight: 800, color: NAVY, letterSpacing: '-0.02em', lineHeight: 1.15 }}>Examination Invigilators</Typography>
                {selected ? (
                  <Chip size="small" label={`${selected.list?.examinationCode || 'Exam'} / ${selected.list?.listCode || 'List'}`} sx={{ height: 22, fontSize: '0.68rem', fontWeight: 800, bgcolor: '#eef2ff', color: '#3730a3' }} />
                ) : null}
              </Stack>
              <Typography sx={{ fontSize: { xs: '0.78rem', md: '0.84rem' }, color: '#64748b', mt: 0.35, maxWidth: 780 }}>
                Plan supervision by exam type, room and session. Regeneration rotates teachers, avoids overlaps and preserves completed sessions.
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={0.9} alignItems="center" flexWrap="wrap" useFlexGap sx={{ width: { xs: '100%', lg: 'auto' } }}>
            <Button variant="contained" size="small" startIcon={<AutorenewOutlinedIcon />} onClick={() => void openWizard(true)}
              sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 2, px: 1.9, height: 38, fontWeight: 800, fontSize: '0.8rem', whiteSpace: 'nowrap', boxShadow: '0 6px 16px rgba(0,4,53,0.18)', '&:hover': { bgcolor: '#0b1a4a' } }}>
              {assignments.length > 0 ? 'Regenerate' : 'Generate'}
            </Button>
            <Button variant="outlined" size="small" startIcon={<HistoryOutlinedIcon sx={{ fontSize: 18 }} />} onClick={() => void openRegenerationHistory()}
              sx={{ textTransform: 'none', borderRadius: 2, height: 38, px: 1.5, fontWeight: 700, fontSize: '0.8rem', bgcolor: '#fff', borderColor: '#dbe2ef', color: '#334155' }}>
              History
            </Button>
            <Tooltip title={selected ? 'Download invigilation PDF' : 'Select a list to download'}>
              <span>
                <IconButton size="small" disabled={!selected} onClick={() => void downloadInvigilatorPdf()}
                  sx={{ width: 38, height: 38, borderRadius: 2, border: '1px solid #dbe2ef', bgcolor: '#fff', color: '#334155', '&:hover': { bgcolor: '#f8fafc' } }}>
                  <DownloadOutlinedIcon sx={{ fontSize: 19 }} />
                </IconButton>
              </span>
            </Tooltip>
            <Tooltip title="More actions">
              <IconButton size="small" onClick={(e) => setActionsAnchor(e.currentTarget)}
                sx={{ width: 38, height: 38, borderRadius: 2, border: '1px solid #dbe2ef', bgcolor: '#fff', color: '#334155', '&:hover': { bgcolor: '#f8fafc' } }}>
                <MoreVertOutlinedIcon sx={{ fontSize: 20 }} />
              </IconButton>
            </Tooltip>
          </Stack>
        </Box>

        <Divider />

        <Box sx={{ px: { xs: 2, md: 2.5 }, py: 1.5, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', xl: 'minmax(220px, 1.1fr) minmax(260px, 1.6fr) auto' }, gap: 1.25, alignItems: 'center', bgcolor: 'rgba(255,255,255,0.72)' }}>
          <FormControl size="small" fullWidth>
            <InputLabel>Examination Type</InputLabel>
            <Select label="Examination Type" value={selectedExamTypeId} onChange={(e) => { setSelectedExamTypeId(e.target.value); setSelectedListId(''); }} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
              <MenuItem value="">{pageTab === 1 ? 'Select type for Room Summary' : 'All types'}</MenuItem>
              {examTypes.map((t) => <MenuItem key={t.id} value={t.id}>{t.name} ({t.academicYear} {t.term})</MenuItem>)}
            </Select>
          </FormControl>
          <FormControl size="small" fullWidth>
            <InputLabel>Examination List</InputLabel>
            <Select label="Examination List" value={selectedListId} onChange={(e) => setSelectedListId(e.target.value)} sx={{ bgcolor: '#fff', borderRadius: 2 }}>
              <MenuItem value="">Select examination list</MenuItem>
              {listsForSelectedType.map((l) => (
                <MenuItem key={l.id} value={l.id}>{(l.examinationCode || 'EX')} / {(l.listCode || 'EL')} · {l.examinationName || l.academicYear} · {l.academicYear} {l.term}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap sx={{ display: { xs: 'none', xl: 'flex' } }}>
            <Chip size="small" label={selectedListId ? `${assignments.length} assignments` : `${listsForSelectedType.length} lists`} sx={{ height: 24, fontSize: '0.7rem', fontWeight: 700, bgcolor: '#eef2ff', color: '#3730a3' }} />
            {selected ? <Chip size="small" label={`${stats?.totalExaminationDays || 0} exam days`} sx={{ height: 24, fontSize: '0.7rem', fontWeight: 700 }} /> : null}
            {stats?.unassignedRooms ? <Chip size="small" color="warning" label={`${stats.unassignedRooms} unassigned`} sx={{ height: 24, fontSize: '0.7rem', fontWeight: 700 }} /> : null}
          </Stack>
        </Box>
      </Paper>

      <Menu anchorEl={actionsAnchor} open={Boolean(actionsAnchor)} onClose={() => setActionsAnchor(null)} PaperProps={{ sx: { minWidth: 220, borderRadius: 2, mt: 0.75 } }}>
        <MenuItem onClick={() => { setActionsAnchor(null); void openRegenerationHistory(); }} sx={{ gap: 1, fontSize: '0.84rem' }}>
          <HistoryOutlinedIcon sx={{ fontSize: 18, color: '#475569' }} /> Regeneration history
        </MenuItem>
        <MenuItem disabled={!selected} onClick={() => { setActionsAnchor(null); void downloadInvigilatorPdf(); }} sx={{ gap: 1, fontSize: '0.84rem' }}>
          <DownloadOutlinedIcon sx={{ fontSize: 18, color: '#475569' }} /> Download PDF
        </MenuItem>
        <Divider />
        <MenuItem disabled={!selectedExamTypeId && !selectedListId} onClick={() => { setActionsAnchor(null); void handleClear(); }} sx={{ gap: 1, fontSize: '0.84rem', color: '#dc2626' }}>
          <DeleteOutlineOutlinedIcon sx={{ fontSize: 18 }} /> Clear assignments
        </MenuItem>
      </Menu>

      <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden', bgcolor: '#fff' }}>
        <Tabs value={pageTab} onChange={(_, v) => setPageTab(v as 0 | 1)} variant="fullWidth" sx={{ minHeight: 44, '& .MuiTab-root': { textTransform: 'none', fontWeight: 800, minHeight: 44, fontSize: { xs: '0.78rem', sm: '0.84rem' }, color: '#64748b' }, '& .Mui-selected': { color: NAVY }, '& .MuiTabs-indicator': { bgcolor: NAVY, height: 3, borderRadius: 3 } }}>
          <Tab icon={<GroupsOutlinedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Invigilator Management" value={0} />
          <Tab icon={<MeetingRoomOutlinedIcon sx={{ fontSize: 18 }} />} iconPosition="start" label="Room Summary" value={1} />
        </Tabs>
      </Paper>

      {pageTab === 1 ? (
        <ExaminationRoomSummaryTab
          examTypes={examTypes}
          lists={listsForSelectedType}
          selectedExamTypeId={selectedExamTypeId}
          selectedListId={selectedListId}
        />
      ) : (
      <>

      {loading ? <Box sx={{ py: 5, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : null}

      {!selectedListId && !selectedExamTypeId ? <Alert severity="info">Select an Examination Type to view all class timetables, or select a specific examination list to view room assignments and coverage.</Alert> : null}

      {selectedExamTypeId && typeTimetables.length > 0 ? (
        <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
          <Box sx={{ p: 2, px: 2.5, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
            <Typography sx={{ fontWeight: 800, color: NAVY }}>Class Examination Timetables</Typography>
            <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>All classes under the selected examination type. Invigilators are generated only where a class has an exam slot on the timetable.</Typography>
          </Box>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {['Class', 'Exam Code', 'Start Date', 'End Date', 'Exam Slots', 'Sessions'].map((h) => <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase' }}>{h}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {typeTimetables.map((tt: any) => {
                  const slots = tt.slots || [];
                  const dates = [...new Set(slots.map((s: any) => s.examDate))].sort();
                  return (
                    <TableRow key={tt.id} hover>
                      <TableCell sx={{ fontWeight: 700, color: NAVY }}>{tt.className}</TableCell>
                      <TableCell><Chip size="small" label={tt.examinationCode || '—'} /></TableCell>
                      <TableCell>{tt.startDate}</TableCell>
                      <TableCell>{tt.endDate}</TableCell>
                      <TableCell>{slots.length} slot(s) / {dates.length} day(s)</TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                          {slots.slice(0, 6).map((sl: any, i: number) => (
                            <Chip key={i} size="small" variant="outlined" label={`${sl.examDate} ${sl.sessionName || (sl.session === 'MORNING' ? 'Morning' : 'Afternoon')} ${sl.startTime || ''}-${sl.endTime || ''}`} sx={{ fontSize: '0.68rem' }} />
                          ))}
                          {slots.length > 6 ? <Chip size="small" label={`+${slots.length - 6} more`} /> : null}
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ) : null}

      {selected && stats ? (
        <>
          {(selected as any).classesWithoutTimetable?.length ? (
            <Alert severity={(selected as any).roomsUsingListTimetable?.length ? 'warning' : 'error'} sx={{ borderRadius: 2 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.84rem' }}>
                {(selected as any).classesWithoutTimetable.length} class{(selected as any).classesWithoutTimetable.length === 1 ? '' : 'es'} have no examination timetable
              </Typography>
              <Typography sx={{ fontSize: '0.78rem', mt: 0.25 }}>
                {((selected as any).classesWithoutTimetable as string[]).slice(0, 8).join(', ')}
                {((selected as any).classesWithoutTimetable as string[]).length > 8 ? ` +${(selected as any).classesWithoutTimetable.length - 8} more` : ''}.
                {(selected as any).roomsUsingListTimetable?.length
                  ? ` Their rooms use the list timetable for invigilation (${(selected as any).roomsUsingListTimetable.length} room${(selected as any).roomsUsingListTimetable.length === 1 ? '' : 's'}). Add a class timetable if those classes sit different papers or times.`
                  : ' The list also has no timetable slots, so those rooms cannot be invigilated until a timetable is added.'}
              </Typography>
            </Alert>
          ) : null}
          {unassigned.length ? (
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              <Typography sx={{ fontWeight: 700, fontSize: '0.84rem' }}>
                {unassigned.length} room-session{unassigned.length === 1 ? '' : 's'} could not be fully assigned in the last generation
              </Typography>
              <Typography sx={{ fontSize: '0.78rem', mt: 0.25 }}>
                {unassigned.slice(0, 6).map((u) => `${u.roomName} · ${u.date} · ${u.session} (${u.assigned}/${u.needed})`).join('; ')}
                {unassigned.length > 6 ? ` +${unassigned.length - 6} more` : ''}. Add more teachers or reduce invigilators per room.
              </Typography>
            </Alert>
          ) : null}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0,1fr))', md: 'repeat(5, minmax(0,1fr))' }, gap: { xs: 1, sm: 1.25 } }}>
            <StatCard label="Exam Days" value={stats.totalExaminationDays} icon={<EventNoteOutlinedIcon />} tone="#2563eb" />
            <StatCard label="Exam Rooms" value={stats.totalExaminationRooms} icon={<MeetingRoomOutlinedIcon />} tone="#0891b2" />
            <StatCard label="Available Teachers" value={stats.availableTeachers} icon={<PersonSearchOutlinedIcon />} tone="#059669" />
            <StatCard label="Assigned Invigilators" value={stats.assignedInvigilators} icon={<GroupsOutlinedIcon />} tone="#7c3aed" />
            <StatCard label="Unassigned Room-Sessions" value={stats.unassignedRooms} icon={<WarningAmberOutlinedIcon />} tone="#d97706" />
          </Box>

          <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ p: { xs: 1.75, md: 2.25 }, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
              <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                    <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: { xs: '0.98rem', md: '1.05rem' } }}>Room Invigilation Overview</Typography>
                    <Chip size="small" label={`${roomSummaries.length} room${roomSummaries.length === 1 ? '' : 's'}`} sx={{ height: 22, fontSize: '0.68rem', fontWeight: 700 }} />
                  </Stack>
                  <Typography sx={{ fontSize: { xs: '0.72rem', md: '0.78rem' }, color: '#64748b', mt: 0.25 }}>Coverage by room, class and exam session. Completed sessions are kept for reference.</Typography>
                </Box>
                <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon sx={{ fontSize: 16 }} />} onClick={() => void downloadRoomOverviewAllDatesPdf()}
                  sx={{ display: { xs: 'none', sm: 'inline-flex' }, textTransform: 'none', borderRadius: 1.75, fontWeight: 700, bgcolor: '#fff', height: 34, whiteSpace: 'nowrap' }}>
                  PDF
                </Button>
              </Stack>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', lg: 'repeat(4, minmax(0, 1fr))' }, gap: 1 }}>
                <FormControl size="small" fullWidth><InputLabel>Date</InputLabel>
                  <Select label="Date" value={filterDate} onChange={(e)=>setFilterDate(e.target.value)} sx={{ bgcolor: '#fff', borderRadius: 2 }}><MenuItem value="">All dates</MenuItem>{filterDates.map((d)=><MenuItem key={d} value={d}>{d}</MenuItem>)}</Select>
                </FormControl>
                <FormControl size="small" fullWidth><InputLabel>Session</InputLabel>
                  <Select label="Session" value={filterSession} onChange={(e)=>setFilterSession(e.target.value)} sx={{ bgcolor: '#fff', borderRadius: 2 }}><MenuItem value="">All</MenuItem>{filterSessions.map((session) => <MenuItem key={session.code} value={session.code}>{session.name}{session.startTime ? ` · ${session.startTime}` : ''}</MenuItem>)}</Select>
                </FormControl>
                <TextField size="small" label="Room" value={filterRoom} onChange={(e)=>setFilterRoom(e.target.value)} fullWidth sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
                <TextField size="small" label="Invigilator name" value={filterInvigilator} onChange={(e)=>setFilterInvigilator(e.target.value)} fullWidth sx={{ '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: 2 } }} />
              </Box>
            </Box>

            <TableContainer sx={{ display: { xs: 'none', md: 'block' } }}>
              <Table size="small" sx={{ minWidth: 900 }}>
                <TableHead>
                  <TableRow>
                    {['Room','Class assigned','Class with exam slots','Invigilators','Coverage status','Actions'].map((h)=>(
                      <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.7rem', textTransform: 'uppercase', bgcolor: '#fff', whiteSpace: 'nowrap' }}>{h}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {roomSummaries.length === 0 ? (
                    <TableRow><TableCell colSpan={6} sx={{ py: 4, textAlign: 'center', color: '#64748b' }}>No room data for selected filters.</TableCell></TableRow>
                  ) : roomSummaries.map((r: any) => {
                    const meta = roomStatusMeta(r.status);
                    return (
                      <TableRow key={r.roomId} hover>
                        <TableCell sx={{ fontWeight: 700, color: NAVY, whiteSpace: 'nowrap' }}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</TableCell>
                        <TableCell sx={{ maxWidth: 200 }}><Typography sx={{ fontSize: '0.78rem' }}>{r.classAssigned.length ? r.classAssigned.join(', ') : '—'}</Typography></TableCell>
                        <TableCell sx={{ maxWidth: 200 }}><Typography sx={{ fontSize: '0.78rem' }}>{r.classWithExamSlots.length ? r.classWithExamSlots.join(', ') : '—'}</Typography></TableCell>
                        <TableCell>
                          <Typography sx={{ fontWeight: 700 }}>{r.invigilators.length}</Typography>
                          <Typography sx={{ fontSize: '0.7rem', color: '#64748b', maxWidth: 170 }} noWrap>{r.invigilators.slice(0,2).join(', ')}{r.invigilators.length > 2 ? ` +${r.invigilators.length-2}` : ''}</Typography>
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap" useFlexGap>
                            <Chip size="small" color={meta.color} label={meta.label} sx={{ height: 22, fontSize: '0.68rem', fontWeight: 700 }} />
                            {r.completedSlots ? <Chip size="small" variant="outlined" label={`${r.completedSlots} completed`} sx={{ height: 22, fontSize: '0.66rem' }} /> : null}
                          </Stack>
                          {r.missingDates.length ? <Typography sx={{ fontSize: '0.68rem', color: '#b45309', mt: 0.5 }}>Missing: {r.missingDates.slice(0,2).join(', ')}{r.missingDates.length>2?` +${r.missingDates.length-2}`:''}</Typography> : null}
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" spacing={0.75}>
                            <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon sx={{ fontSize: 14 }} />} onClick={() => void downloadSingleRoomAllDatesPdf(r)} sx={{ textTransform: 'none', borderRadius: 1.5, minWidth: 0, px: 1, height: 30, fontSize: '0.72rem' }}>PDF</Button>
                            <Button size="small" variant="outlined" onClick={() => setRoomView(r)} sx={{ textTransform: 'none', borderRadius: 1.5, height: 30, fontSize: '0.72rem' }}>View</Button>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>

            <Box sx={{ display: { xs: 'block', md: 'none' }, p: 1.25, bgcolor: '#f8fafc' }}>
              {roomSummaries.length === 0 ? (
                <Box sx={{ p: 3, textAlign: 'center', color: '#64748b', fontSize: '0.82rem' }}>No room data for selected filters.</Box>
              ) : roomSummaries.map((r: any) => {
                const meta = roomStatusMeta(r.status);
                return (
                  <Paper key={r.roomId} variant="outlined" sx={{ p: 1.4, mb: 1.1, borderRadius: 2, bgcolor: '#fff' }}>
                    <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="flex-start">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.9rem' }} noWrap>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</Typography>
                        <Typography sx={{ fontSize: '0.7rem', color: '#64748b' }} noWrap>{r.classAssigned.join(', ') || 'No class assigned'}</Typography>
                      </Box>
                      <Chip size="small" color={meta.color} label={meta.label} sx={{ height: 22, fontSize: '0.66rem', fontWeight: 700, flexShrink: 0 }} />
                    </Stack>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                      <Chip size="small" label={`${r.invigilators.length} invigilator${r.invigilators.length === 1 ? '' : 's'}`} sx={{ height: 22, fontSize: '0.66rem' }} />
                      <Chip size="small" label={`${r.totalSlots} session${r.totalSlots === 1 ? '' : 's'}`} sx={{ height: 22, fontSize: '0.66rem' }} />
                      {r.completedSlots ? <Chip size="small" variant="outlined" label={`${r.completedSlots} completed`} sx={{ height: 22, fontSize: '0.64rem' }} /> : null}
                      {r.missingDates.length ? <Chip size="small" color="warning" label={`${r.missingDates.length} missing`} sx={{ height: 22, fontSize: '0.66rem' }} /> : null}
                    </Stack>
                    <Typography sx={{ fontSize: '0.72rem', color: '#475569', mt: 0.9 }} noWrap>{r.invigilators.length ? r.invigilators.join(', ') : 'No invigilators assigned'}</Typography>
                    <Stack direction="row" spacing={0.75} sx={{ mt: 1.1 }}>
                      <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon sx={{ fontSize: 14 }} />} onClick={() => void downloadSingleRoomAllDatesPdf(r)} sx={{ flex: 1, textTransform: 'none', borderRadius: 1.5, height: 32, fontSize: '0.72rem' }}>PDF</Button>
                      <Button size="small" variant="contained" onClick={() => setRoomView(r)} sx={{ flex: 1, textTransform: 'none', borderRadius: 1.5, height: 32, fontSize: '0.72rem', bgcolor: NAVY, '&:hover': { bgcolor: '#0b1a4a' } }}>View</Button>
                    </Stack>
                  </Paper>
                );
              })}
            </Box>
          </Paper>
        </>
      ) : null}

      <Dialog open={!!roomView} onClose={() => setRoomView(null)} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
        <DialogTitle sx={{ px: 3, py: 2.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '1.1rem' }}>Room Invigilation Details</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mt: 0.25 }}>{roomView?.roomName}{roomView?.roomNumber ? ` (${roomView.roomNumber})` : ''} · All exam days, classes and invigilators</Typography>
        </DialogTitle>
        <DialogContent sx={{ bgcolor: '#f8fafc', px: 3, py: 3 }}>
          {roomView ? (
            <Stack spacing={2}>
              <Alert severity={roomStatusMeta(roomView.status).severity}>
                Status: {roomStatusMeta(roomView.status).label}{roomView.completedSlots ? ` · ${roomView.completedSlots} completed session${roomView.completedSlots === 1 ? '' : 's'}` : ''}
              </Alert>
              <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2 }}>
                <Table size="small" sx={{ minWidth: 760 }}>
                  <TableHead><TableRow>{['Date','Session','Time','Classes with Exam','Invigilator(s)','Status','Actions'].map(h=><TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase' }}>{h}</TableCell>)}</TableRow></TableHead>
                  <TableBody>
                    {(roomView.details || []).sort((a:any,b:any)=>a.examDate.localeCompare(b.examDate)||String(a.startTime || '').localeCompare(String(b.startTime || ''))).map((d:any, i:number) => {
                      const invs = d.invigilators || [];
                      return (
                      <TableRow key={i} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{fmtDate(d.examDate)}</TableCell>
                        <TableCell>{sessionNameOf(d)}</TableCell>
                        <TableCell>{d.startTime} - {d.endTime}</TableCell>
                        <TableCell>{(d.classNames||[]).join(', ') || '—'}</TableCell>
                        <TableCell>
                          {invs.length ? (
                            <Stack spacing={0.75}>
                              {invs.map((x:any) => {
                                const a = assignments.find((as) => as.id === x.id);
                                return (
                                  <Box key={x.id} sx={{ p: 0.75, border: '1px solid #e2e8f0', borderRadius: 1.5, bgcolor: '#fff' }}>
                                    <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: NAVY }}>{x.teacherName}</Typography>
                                    <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
                                      <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon sx={{ fontSize: 14 }} />} disabled={!a} onClick={() => a && void openEdit(a)} sx={{ textTransform: 'none', borderRadius: 1.25, px: 1, py: 0.25, minHeight: 28, fontSize: '0.72rem' }}>Change</Button>
                                      <Button size="small" variant="outlined" startIcon={<SwapHorizOutlinedIcon sx={{ fontSize: 14 }} />} disabled={!a} onClick={() => a && openMoveInvigilator(a)} sx={{ textTransform: 'none', borderRadius: 1.25, px: 1, py: 0.25, minHeight: 28, fontSize: '0.72rem' }}>Move</Button>
                                      <Button size="small" variant="outlined" color="error" startIcon={<DeleteOutlineOutlinedIcon sx={{ fontSize: 14 }} />} disabled={!a} onClick={() => a && void handleDeleteInvigilator(a)} sx={{ textTransform: 'none', borderRadius: 1.25, px: 1, py: 0.25, minHeight: 28, fontSize: '0.72rem' }}>Delete</Button>
                                    </Stack>
                                  </Box>
                                );
                              })}
                            </Stack>
                          ) : <Typography component="span" sx={{ color: '#dc2626', fontSize: '0.8rem' }}>Missing</Typography>}
                        </TableCell>
                        <TableCell>
                          {d.completed
                            ? <Chip size="small" label="Completed" variant="outlined" />
                            : <Chip size="small" color={d.status === 'COVERED' ? 'success' : 'error'} label={d.status === 'COVERED' ? 'Covered' : 'Missing'} />}
                        </TableCell>
                        <TableCell>
                          <Button size="small" variant="contained" onClick={() => {
                            const listId = selected?.list?.id || selectedListId;
                            if (!listId) return;
                            void openAddInvigilator({
                              examinationListId: listId,
                              roomId: roomView.roomId,
                              roomName: roomView.roomName,
                              examDate: toDateKey(d.examDate),
                              session: d.session,
                              sessionCode: d.sessionCode || d.session,
                              sessionName: sessionNameOf(d),
                            });
                          }} sx={{ textTransform: 'none', borderRadius: 1.5, fontSize: '0.72rem', bgcolor: NAVY, '&:hover': { bgcolor: '#0b1a4a' } }}>Add</Button>
                        </TableCell>
                      </TableRow>
                    );})}
                    {!(roomView.details||[]).length ? <TableRow><TableCell colSpan={7} sx={{ py: 3, textAlign: 'center', color: '#64748b' }}>No exam slots for this room in selected filters.</TableCell></TableRow> : null}
                  </TableBody>
                </Table>
              </TableContainer>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Button onClick={() => setRoomView(null)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={wizardOpen} onClose={() => !generating && setWizardOpen(false)} fullWidth maxWidth="lg" PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
        <DialogTitle sx={{ px: 3, py: 2.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '1.15rem' }}>{regenMode ? 'Regenerate Invigilator Assignments' : 'Generate Invigilator Assignments'}</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mt: 0.25 }}>
            {regenMode ? 'Select examination scope, review previously selected teachers, and regenerate room supervision without changing timetables or student allocations.' : 'Choose an examination type, select one or more examination lists, then configure teachers and assignment mode.'}
          </Typography>
        </DialogTitle>
        <DialogContent sx={{ bgcolor: '#f8fafc', px: 3, py: 3 }}>
          <Stepper activeStep={wizardStep} alternativeLabel sx={{ mb: 3, pt: 1 }}>
            {steps.map((s) => <Step key={s}><StepLabel>{s}</StepLabel></Step>)}
          </Stepper>

          {wizardStep === 0 && (
            <Stack spacing={2}>
              <Paper elevation={0} sx={{ p: 2.25, border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#fff' }}>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} justifyContent="space-between">
                  <Box>
                    <Typography sx={{ fontWeight: 800, color: NAVY }}>Choose Examination</Typography>
                    <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>Pick an examination type, then select one or more examination lists to generate invigilators for.</Typography>
                  </Box>
                  <Chip
                    label={`${wizardScopeStats.lists} list${wizardScopeStats.lists === 1 ? '' : 's'} · ${wizardScopeStats.rooms} rooms`}
                    sx={{ bgcolor: wizardScopeStats.lists ? '#ecfdf5' : '#f8fafc', color: wizardScopeStats.lists ? '#047857' : '#64748b', fontWeight: 700, border: '1px solid', borderColor: wizardScopeStats.lists ? '#a7f3d0' : '#e2e8f0' }}
                  />
                </Stack>

                <Box sx={{ mt: 2 }}>
                  <Autocomplete
                    options={examTypes}
                    value={examTypes.find((t) => t.id === wizardTypeId) || null}
                    onChange={(_, v) => void handleWizardTypeChange(v?.id || '')}
                    getOptionLabel={(o) => o ? `${o.name} · ${o.academicYear} ${o.term}` : ''}
                    isOptionEqualToValue={(o, v) => o.id === v.id}
                    renderInput={(params) => <TextField {...params} label="Examination type" size="small" placeholder="All examination types" />}
                    PaperComponent={(props) => <Paper {...props} sx={{ borderRadius: 2, mt: 0.5 }} />}
                  />
                </Box>
              </Paper>

              <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2, overflow: 'hidden', bgcolor: '#fff' }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} justifyContent="space-between" alignItems={{ sm: 'center' }} sx={{ px: 2, py: 1.5, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <Box>
                    <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.92rem' }}>Examination Lists</Typography>
                    <Typography sx={{ fontSize: '0.74rem', color: '#64748b' }}>{wizardTypeId ? 'Lists under the selected examination type that have rooms' : 'All examination lists with rooms in this organization'}</Typography>
                  </Box>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="outlined" disabled={wizardListsLoading || !wizardLists.length} onClick={() => setWizardListIds(wizardLists.map((l) => l.id))} sx={{ textTransform: 'none', borderRadius: 1.5 }}>Select all</Button>
                    <Button size="small" variant="text" disabled={!wizardListIds.length} onClick={() => setWizardListIds([])} sx={{ textTransform: 'none', color: '#64748b' }}>Clear</Button>
                  </Stack>
                </Stack>

                {wizardListsLoading ? (
                  <Stack alignItems="center" justifyContent="center" sx={{ py: 5 }} spacing={1}>
                    <CircularProgress size={22} />
                    <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>Loading examination lists...</Typography>
                  </Stack>
                ) : wizardLists.length === 0 ? (
                  <Box sx={{ p: 4, textAlign: 'center', color: '#64748b' }}>
                    <Typography sx={{ fontWeight: 700, color: NAVY }}>No examination lists found</Typography>
                    <Typography sx={{ fontSize: '0.8rem' }}>Generate an examination list first, or choose another examination type.</Typography>
                  </Box>
                ) : (
                  <Box sx={{ maxHeight: 320, overflow: 'auto', p: 1.25, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1 }}>
                    {wizardLists.map((l) => {
                      const checked = wizardListIds.includes(l.id);
                      return (
                        <Paper
                          key={l.id}
                          elevation={0}
                          onClick={() => toggleWizardList(l.id)}
                          sx={{
                            p: 1.5,
                            border: '1.5px solid',
                            borderColor: checked ? NAVY : '#e2e8f0',
                            borderRadius: 2,
                            bgcolor: checked ? '#f5f7ff' : '#fff',
                            cursor: 'pointer',
                            transition: 'all .15s ease',
                            '&:hover': { borderColor: checked ? NAVY : '#94a3b8', boxShadow: '0 4px 12px rgba(15,23,42,0.06)' },
                          }}
                        >
                          <Stack direction="row" spacing={1} alignItems="flex-start">
                            <Checkbox checked={checked} onChange={() => toggleWizardList(l.id)} onClick={(e) => e.stopPropagation()} size="small" sx={{ p: 0.25 }} />
                            <Box sx={{ minWidth: 0, flex: 1 }}>
                              <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.86rem', lineHeight: 1.3 }} noWrap>
                                {l.examinationName || l.examinationCode || 'Examination list'}
                              </Typography>
                              <Typography sx={{ fontSize: '0.72rem', color: '#475569', mt: 0.3 }}>
                                {l.examinationCode || 'EX'} / {l.listCode || 'EL'} · {l.academicYear} {l.term}
                              </Typography>
                              <Stack direction="row" spacing={0.5} sx={{ mt: 0.75 }} flexWrap="wrap" useFlexGap>
                                <Chip size="small" label={`${l.roomCount || 0} rooms`} sx={{ height: 20, fontSize: '0.68rem' }} />
                                <Chip size="small" label={`${l.studentCount || 0} students`} sx={{ height: 20, fontSize: '0.68rem' }} />
                                {l.examinationTypeName ? <Chip size="small" label={l.examinationTypeName} sx={{ height: 20, fontSize: '0.68rem' }} /> : null}
                                {l.status ? <Chip size="small" label={l.status} color={l.status === 'PUBLISHED' ? 'success' : 'default'} sx={{ height: 20, fontSize: '0.68rem' }} /> : null}
                              </Stack>
                            </Box>
                          </Stack>
                        </Paper>
                      );
                    })}
                  </Box>
                )}
              </Paper>

              {wizardListIds.length ? (
                <Alert severity="info" sx={{ borderRadius: 2 }}>
                  {wizardListIds.length} list{wizardListIds.length === 1 ? '' : 's'} selected · {wizardScopeStats.rooms} rooms · {wizardScopeStats.students} students. Continue to choose invigilators.
                </Alert>
              ) : null}
            </Stack>
          )}

          {wizardStep === 1 && (
            <Paper elevation={0} sx={{ p: 2, border: '1px solid #e2e8f0', borderRadius: 2 }}>
              <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5} sx={{ mb: 1.5 }}>
                <Box>
                  <Typography sx={{ fontWeight: 800, color: NAVY }}>{regenMode ? 'Select Teachers for Regeneration' : 'Select Teachers / Invigilators'}</Typography>
                  <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>
                    {regenMode ? 'Only teachers previously used in the selected lists are loaded. Enable Include all to load other eligible teachers.' : 'Source: existing IAM/organization user records.'}
                  </Typography>
                  {regenMode ? (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mt: 0.75 }}>
                      {wizardSelectedLists.map((list) => (
                        <Chip key={list.id} size="small" variant="outlined" label={list.listCode || list.examinationName || list.id} />
                      ))}
                    </Stack>
                  ) : null}
                </Box>
                <Stack direction="row" spacing={1} useFlexGap>
                  <Button size="small" variant="outlined" onClick={() => setPickedTeacherIds((prev) => Array.from(new Set([...prev, ...filteredTeachers.map((t) => t.id)])))} sx={{ textTransform: 'none' }}>Select all</Button>
                  <Button size="small" variant="outlined" onClick={() => setPickedTeacherIds((prev) => prev.filter((id) => !filteredTeachers.some((t) => t.id === id)))} sx={{ textTransform: 'none' }}>Deselect</Button>
                </Stack>
              </Stack>

              {regenMode ? (
                <Paper variant="outlined" sx={{ p: 1.5, mb: 1.5, borderRadius: 2, bgcolor: '#f8fafc' }}>
                  <FormControlLabel
                    control={<Checkbox checked={regenIncludeAll} onChange={(e) => setRegenIncludeAll(e.target.checked)} />}
                    label={<Box><Typography sx={{ fontWeight: 700, fontSize: '0.88rem' }}>Include all teachers, including those not previously used in the selected lists.</Typography><Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>When checked, all eligible teachers are retrieved and selected by default. Newly included teachers are clearly marked.</Typography></Box>}
                  />
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                    <Chip size="small" label={`${regenContext?.stats.previouslySelectedTeachers ?? 0} used in selected lists`} color="primary" variant="outlined" />
                    {regenIncludeAll ? <Chip size="small" label={`${regenContext?.stats.availableTeachers ?? 0} eligible in organization`} variant="outlined" /> : null}
                    <Chip size="small" label={`${pickedTeacherIds.length} selected`} sx={{ bgcolor: '#ecfdf5', color: '#047857', fontWeight: 700 }} />
                    {regenContext?.stats.peakRoomsPerSession ? <Chip size="small" label={`peak ${regenContext.stats.peakRoomsPerSession} rooms/session`} variant="outlined" /> : null}
                    {regenContext?.stats.completedSessions ? <Chip size="small" label={`${regenContext.stats.completedSessions} completed sessions kept`} variant="outlined" /> : null}
                  </Stack>
                  {regenContext?.stats.peakRoomsPerSession ? <Typography sx={{ mt: 1, fontSize: '0.75rem', color: '#64748b' }}>Exact availability, including teachers already booked in other lists, is checked in the next step.</Typography> : null}
                </Paper>
              ) : null}

              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 1.5 }}>
                <TextField size="small" placeholder="Search teacher by name" value={teacherSearch} onChange={(e) => setTeacherSearch(e.target.value)} fullWidth />
                {!regenMode ? <Chip label={`${pickedTeacherIds.length} selected`} /> : null}
              </Stack>

              {regenLoading ? (
                <Box sx={{ py: 4, display: 'grid', placeItems: 'center' }}><CircularProgress size={24} /></Box>
              ) : (
                <Box sx={{ maxHeight: 380, overflow: 'auto', border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#fff' }}>
                  <Box sx={{ px: 1.5, py: 0.9, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0', position: 'sticky', top: 0, zIndex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                    <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Teacher</Typography>
                    <Typography sx={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>{filteredTeachers.length} shown</Typography>
                  </Box>
                  {filteredTeachers.map((t: any) => {
                    const checked = pickedTeacherIds.includes(t.id);
                    const prev = !!t.previouslySelected;
                    return (
                      <Box key={t.id} sx={{ px: 1.25, py: 0.9, borderBottom: '1px solid #f1f5f9', display: 'flex', alignItems: 'flex-start', gap: 0.75, bgcolor: checked ? '#f8faff' : '#fff', transition: 'background .15s ease' }}>
                        <Checkbox checked={checked} onChange={(e) => setPickedTeacherIds((p) => e.target.checked ? [...p, t.id] : p.filter((id) => id !== t.id))} size="small" sx={{ p: 0.5, mt: 0.1 }} />
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                            <Typography sx={{ fontWeight: 700, fontSize: { xs: '0.82rem', sm: '0.88rem' }, color: NAVY }} noWrap>{t.name}</Typography>
                            {regenMode ? (
                              <Chip size="small" label={prev ? 'Used in selected lists' : 'Newly included'} color={prev ? 'primary' : 'default'} variant={prev ? 'filled' : 'outlined'} sx={{ height: 20, fontSize: '0.62rem', fontWeight: 700 }} />
                            ) : null}
                          </Stack>
                          <Typography sx={{ fontSize: '0.72rem', color: '#64748b', mt: 0.15 }} noWrap>{t.email || '—'} · {t.isTeacher == null ? 'Previously assigned' : t.isTeacher ? 'Teacher' : 'Staff'}</Typography>
                        </Box>
                      </Box>
                    );
                  })}
                  {!filteredTeachers.length ? <Box sx={{ p: 3, color: '#64748b', textAlign: 'center', fontSize: '0.82rem' }}>{regenMode && !regenIncludeAll ? 'No teachers have previous assignments in the selected lists. Enable "Include all teachers" to add teachers.' : 'No teachers/users found.'}</Box> : null}
                </Box>
              )}
            </Paper>
          )}

          {wizardStep === 2 && wizardListIds.length > 0 && (
            <Paper elevation={0} sx={{ p: 2.25, border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#fff' }}>
              <Typography sx={{ fontWeight: 800, color: NAVY, mb: 0.25 }}>Configure Invigilator Assignment</Typography>
              <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mb: 1.5 }}>Choose how invigilators are distributed across the selected examination lists.</Typography>

              <Alert severity="info" sx={{ mb: 2, borderRadius: 2 }}>
                <b>Scope:</b> {wizardSelectedLists.length} list{wizardSelectedLists.length === 1 ? '' : 's'} · {wizardScopeStats.rooms} rooms · {wizardScopeStats.students} students
                <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {wizardSelectedLists.slice(0, 6).map((l) => (
                    <Chip key={l.id} size="small" label={`${l.examinationCode || 'EX'} / ${l.listCode || 'EL'}`} sx={{ height: 22, fontSize: '0.7rem' }} />
                  ))}
                  {wizardSelectedLists.length > 6 ? <Chip size="small" label={`+${wizardSelectedLists.length - 6} more`} sx={{ height: 22, fontSize: '0.7rem' }} /> : null}
                </Box>
              </Alert>

              {regenMode ? (
                <Alert severity="info" icon={<AutorenewOutlinedIcon fontSize="small" />} sx={{ mb: 1.25, borderRadius: 2 }}>
                  {rotationMode === 'DAILY' ? (
                    <><b>Daily continuity:</b> the generator will keep a room’s teacher for that day when possible, while avoiding conflicts within this regeneration scope.</>
                  ) : rotationMode === 'NONE' ? (
                    <><b>Fixed room assignment:</b> the generator will try to keep the same teacher in that room across sessions, while avoiding conflicts within this regeneration scope.</>
                  ) : (
                    <><b>Session rotation:</b> the generator will rotate teachers between sessions when alternatives are available. Sessions that have already ended keep their existing assignments.</>
                  )}
                </Alert>
              ) : null}
              {regenMode ? (
                <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                  Existing bookings outside the selected lists will not block regeneration, as requested. This can assign a teacher to overlapping exams in those other lists.
                </Alert>
              ) : null}

              <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as 'AUTO' | 'MANUAL')}>
                <Paper variant="outlined" sx={{ p: 1.5, mb: 1.5, borderRadius: 2 }}>
                  <FormControlLabel value="AUTO" control={<Radio />} label={<Box><Typography sx={{ fontWeight: 700 }}>Automatic assignment</Typography><Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>Distribute selected teachers across all rooms and sessions, balancing load and avoiding same-session conflicts.</Typography></Box>} />
                </Paper>
                <Paper variant="outlined" sx={{ p: 1.5, borderRadius: 2, opacity: wizardManualEnabled ? 1 : 0.6 }}>
                  <FormControlLabel value="MANUAL" disabled={!wizardManualEnabled} control={<Radio />} label={<Box><Typography sx={{ fontWeight: 700 }}>Manual configuration</Typography><Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>{wizardManualEnabled ? 'Set invigilators required per room (default applied; override per room below).' : 'Select exactly one examination list to configure per-room counts. For multiple lists, use Automatic.'}</Typography></Box>} />
                </Paper>
              </RadioGroup>

              <Stack direction={{ xs: 'column', sm: 'row' } as any} spacing={1.5} sx={{ mt: 2, mb: 2 }}>
                <TextField size="small" type="number" label="Default invigilators per room" value={defaultPerRoom} onChange={(e) => setDefaultPerRoom(Math.max(1, Number(e.target.value) || 1))} sx={{ width: 260 }} />
                <FormControl size="small" sx={{ minWidth: 260 }}>
                  <InputLabel>Invigilator rotation</InputLabel>
                  <Select label="Invigilator rotation" value={rotationMode} onChange={(e) => setRotationMode(e.target.value as any)}>
                    <MenuItem value="PER_SESSION">Change every session (recommended)</MenuItem>
                    <MenuItem value="DAILY">Keep same teacher for the day</MenuItem>
                    <MenuItem value="NONE">Keep same teacher across all sessions</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Box sx={{ mb: 2 }}>
                <StaffingPreviewAlert
                  loading={staffingPreviewPending}
                  error={staffingErrorCurrent}
                  preview={staffingPreviewCurrent}
                  onRetry={() => setStaffingPreviewRetry((value) => value + 1)}
                />
              </Box>

              {mode === 'MANUAL' && wizardManualEnabled ? (
                <TableContainer sx={{ maxHeight: 280, border: '1px solid #e2e8f0', borderRadius: 2 }}>
                  <Table size="small" stickyHeader>
                    <TableHead><TableRow><TableCell sx={{ fontWeight: 800 }}>Room</TableCell><TableCell sx={{ fontWeight: 800 }}>Invigilators required</TableCell></TableRow></TableHead>
                    <TableBody>
                      {wizardRooms.map((r: any) => (
                        <TableRow key={r.id}>
                          <TableCell>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</TableCell>
                          <TableCell><TextField size="small" type="number" value={manualCounts[r.id] ?? defaultPerRoom} onChange={(e) => setManualCounts((prev) => ({ ...prev, [r.id]: Math.max(1, Number(e.target.value) || 1) }))} sx={{ width: 120 }} /></TableCell>
                        </TableRow>
                      ))}
                      {!wizardRooms.length ? <TableRow><TableCell colSpan={2} sx={{ py: 3, textAlign: 'center', color: '#64748b' }}>No rooms found for this examination list.</TableCell></TableRow> : null}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : mode === 'MANUAL' && !wizardManualEnabled ? (
                <Alert severity="warning" sx={{ borderRadius: 2 }}>Manual per-room counts can only be configured for a single examination list. Switch to Automatic, or go back and select one list.</Alert>
              ) : null}
            </Paper>
          )}

          {wizardStep === 3 && wizardListIds.length > 0 && (
            <Paper elevation={0} sx={{ p: 2.25, border: '1px solid #e2e8f0', borderRadius: 2, bgcolor: '#fff' }}>
              <Typography sx={{ fontWeight: 800, color: NAVY, mb: 0.25 }}>{regenMode ? 'Review & Regenerate' : 'Review & Generate'}</Typography>
              <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mb: 1.5 }}>
                {regenMode ? 'Confirm the regeneration scope. Assignments for upcoming sessions will be rotated and replaced; completed sessions keep their records. Timetables, rooms and student allocations will not change.' : 'Confirm the scope before generating invigilator assignments.'}
              </Typography>
              {regenMode ? <Alert severity="warning" sx={{ mb: 1.5, borderRadius: 2 }}>Upcoming assignments in the selected lists will be replaced; completed sessions are preserved. Bookings in other lists will not block regeneration and may overlap. TichaPortal will reflect the latest assignments immediately.</Alert> : null}
              <Box sx={{ mb: 1.5 }}>
                <StaffingPreviewAlert
                  loading={staffingPreviewPending}
                  error={staffingErrorCurrent}
                  preview={staffingPreviewCurrent}
                  onRetry={() => setStaffingPreviewRetry((value) => value + 1)}
                />
              </Box>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.5 }}>
                <Box sx={{ p: 1.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 2 }}>
                  <Typography sx={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Examination</Typography>
                  <Typography sx={{ fontWeight: 800, mt: 0.5, color: NAVY }}>
                    {wizardTypeId ? (examTypes.find((t) => t.id === wizardTypeId)?.name || 'Selected examination type') : 'Multiple examination types'}
                  </Typography>
                  <Typography sx={{ fontSize: '0.82rem', color: '#334155' }}>
                    {wizardSelectedLists.length} list{wizardSelectedLists.length === 1 ? '' : 's'} selected · {wizardScopeStats.rooms} rooms · {wizardScopeStats.students} students
                  </Typography>
                  <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 0.5, maxHeight: 92, overflow: 'auto' }}>
                    {wizardSelectedLists.map((l) => (
                      <Chip key={l.id} size="small" label={`${l.examinationCode || 'EX'} / ${l.listCode || 'EL'}`} sx={{ height: 22, fontSize: '0.68rem' }} />
                    ))}
                  </Box>
                </Box>
                <Box sx={{ p: 1.5, bgcolor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 2 }}>
                  <Typography sx={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Assignment scope</Typography>
                  <Typography sx={{ fontWeight: 800, mt: 0.5, color: NAVY }}>{pickedTeacherIds.length} teachers selected</Typography>
                  <Typography sx={{ fontSize: '0.82rem', color: '#334155' }}>
                    Mode: {mode} · Default per room: {defaultPerRoom} · Rotation: {rotationMode}
                  </Typography>
                  {regenMode && regenContext ? (
                    <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 0.75 }}>
                      <Chip size="small" label={`${regenContext.stats.totalExamDates} exam dates`} />
                      <Chip size="small" label={`${regenContext.stats.totalSessions} sessions`} />
                      <Chip size="small" label={`${regenContext.stats.totalRooms} rooms`} />
                      <Chip size="small" label={regenIncludeAll ? `${regenContext.stats.availableTeachers} eligible in organization` : `${regenContext.stats.previouslySelectedTeachers} used in selected lists`} />
                      {regenContext.stats.completedSessions ? <Chip size="small" variant="outlined" label={`${regenContext.stats.completedSessions} completed kept`} /> : null}
                    </Box>
                  ) : null}
                </Box>
              </Box>
              <Alert severity="info" sx={{ mt: 1.5, borderRadius: 2 }}>Invigilators are assigned only where timetable slots exist for allocated classes. The same teacher is never placed in overlapping rooms/sessions, and regeneration prefers a different teacher for each room/session to keep the rotation fair.</Alert>
              {unassigned.length ? <Alert severity="warning" sx={{ mt: 1.5, borderRadius: 2 }}>Some rooms were not fully assigned in previous generation: {unassigned.map((u) => `${u.roomName} ${u.date} ${u.session}`).join(', ')}</Alert> : null}
            </Paper>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between', borderTop: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Button onClick={() => setWizardOpen(false)} disabled={generating} sx={{ textTransform: 'none', color: '#475569' }}>Cancel</Button>
          <Stack direction="row" spacing={1}>
            <Button disabled={wizardStep === 0 || generating} onClick={() => setWizardStep((s) => s - 1)} sx={{ textTransform: 'none', color: '#475569' }}>Back</Button>
            {wizardStep < steps.length - 1 ? (
              <Button variant="contained" disabled={!canNext} onClick={() => setWizardStep((s) => s + 1)} sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 2, px: 2.5 }}>Continue</Button>
            ) : (
              <Button variant="contained" disabled={!canNext || generating || staffingPreviewPending || (!staffingPreviewCurrent && !staffingErrorCurrent)} onClick={submitGenerate} startIcon={generating ? <CircularProgress size={16} color="inherit" /> : undefined} sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 2, px: 2.5 }}>
                {generating ? (regenMode ? 'Regenerating...' : 'Generating...') : (regenMode ? 'Regenerate Assignments' : 'Generate Assignments')}
              </Button>
            )}
          </Stack>
        </DialogActions>
      </Dialog>

      <Dialog open={regenHistoryOpen} onClose={() => setRegenHistoryOpen(false)} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
        <DialogTitle sx={{ px: 3, py: 2.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '1.1rem' }}>Invigilator Regeneration History</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mt: 0.25 }}>Track who regenerated assignments, when, and what changed.</Typography>
        </DialogTitle>
        <DialogContent sx={{ px: 3, py: 2.5, bgcolor: '#f8fafc' }}>
          {regenHistoryLoading ? <Box sx={{ py: 4, display: 'grid', placeItems: 'center' }}><CircularProgress size={24} /></Box> : null}
          {!regenHistoryLoading && !regenHistory.length ? <Alert severity="info">No regeneration history found for the selected scope.</Alert> : null}
          <Stack spacing={1.25}>
            {regenHistory.map((h) => (
              <Paper key={h.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: '#fff' }}>
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
                  <Box>
                    <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.9rem' }}>{h.examinationTypeName || 'Examination'} · {h.academicYear || ''} {h.term || ''}</Typography>
                    <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>{new Date(h.createdAt).toLocaleString()} · {h.performedByName || 'Administrator'}</Typography>
                  </Box>
                  <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                    <Chip size="small" label={`${h.selectedTeachers} selected`} />
                    <Chip size="small" label={`${h.totalRooms} rooms`} />
                    <Chip size="small" label={`${h.changedRoomCount || 0} changed`} variant="outlined" />
                    {h.summary?.created != null ? <Chip size="small" label={`${h.summary.created} assigned`} variant="outlined" color="success" /> : null}
                    {h.summary?.completedSessions ? <Chip size="small" label={`${h.summary.completedSessions} completed kept`} variant="outlined" /> : null}
                    <Chip size="small" label={`${h.unassignedRooms} unassigned`} color={h.unassignedRooms ? 'warning' : 'success'} variant="outlined" />
                  </Stack>
                </Stack>
                <Typography sx={{ fontSize: '0.76rem', color: '#334155', mt: 1 }}>
                  Lists: {Array.isArray(h.examinationListNames) ? h.examinationListNames.join(', ') : (Array.isArray(h.examinationListIds) ? h.examinationListIds.join(', ') : '—')}
                </Typography>
                <Typography sx={{ fontSize: '0.76rem', color: '#334155', mt: 0.25 }}>
                  Added teachers: {Array.isArray(h.addedTeacherIds) ? h.addedTeacherIds.length : 0} · Removed: {Array.isArray(h.removedTeacherIds) ? h.removedTeacherIds.length : 0} · Changed assignment records: {h.changedRoomCount || 0}
                </Typography>
                {Array.isArray(h.addedTeacherIds) && h.addedTeacherIds.length ? (
                  <Typography sx={{ fontSize: '0.72rem', color: '#047857', mt: 0.25 }}>
                    Added: {(h.newTeacherNames || []).filter((_, i) => (h.addedTeacherIds || []).includes(h.newTeacherIds?.[i] || '')).slice(0, 6).join(', ') || `${h.addedTeacherIds.length} teacher(s)`}
                  </Typography>
                ) : null}
                {Array.isArray(h.removedTeacherIds) && h.removedTeacherIds.length ? (
                  <Typography sx={{ fontSize: '0.72rem', color: '#b91c1c', mt: 0.25 }}>
                    Removed: {(h.previousTeacherNames || []).filter((_, i) => (h.removedTeacherIds || []).includes(h.previousTeacherIds?.[i] || '')).slice(0, 6).join(', ') || `${h.removedTeacherIds.length} teacher(s)`}
                  </Typography>
                ) : null}
              </Paper>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Button onClick={() => setRegenHistoryOpen(false)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={editOpen} onClose={() => { if (!editSaving) { setEditOpen(false); setEditAvailableTeachers([]); } }} fullWidth maxWidth="md" PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
        <DialogTitle sx={{ px: 3, py: 2.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '1.1rem' }}>Move / Change Invigilator</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mt: 0.25 }}>Select a free teacher to move this session assignment automatically. You can also change room or session.</Typography>
        </DialogTitle>
        <DialogContent sx={{ px: 3, py: 3, bgcolor: '#f8fafc' }}>
          {editAssignment ? (
            <Stack spacing={2.25} sx={{ mt: 0.5 }}>
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                Current: <b>{editAssignment.teacherName}</b> · {editAssignment.roomName}{editAssignment.roomNumber ? ` (${editAssignment.roomNumber})` : ''} · {toDateKey(editAssignment.examDate)} · {sessionNameOf(editAssignment)}
              </Alert>

              <Autocomplete
                options={editAvailableTeachers}
                loading={editTeachersLoading}
                value={editAvailableTeachers.find((t) => t.id === editTeacherId) || null}
                onChange={(_, v) => {
                  const nextId = v?.id || '';
                  setEditTeacherId(nextId);
                  if (nextId && editAssignment && nextId !== editAssignment.teacherUserId) {
                    void saveReplacement(nextId);
                  }
                }}
                getOptionLabel={(o) => o?.name ? `${o.name}${o.email ? ` (${o.email})` : ''}` : ''}
                isOptionEqualToValue={(o, v) => o.id === v.id}
                renderInput={(params) => <TextField {...params} label="Move to free teacher" size="small" placeholder="Search free teachers..." helperText="Only teachers not occupied in this session are listed. Selecting a teacher saves automatically." />}
                PaperComponent={(props) => <Paper {...props} sx={{ borderRadius: 2, mt: 0.5 }} />}
                disabled={editSaving}
              />

              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1.5 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Room</InputLabel>
                  <Select label="Room" value={editRoomId} onChange={(e) => setEditRoomId(e.target.value)} disabled={editSaving}>
                    {(selected?.rooms || []).map((r: any) => (
                      <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>
                    ))}
                  </Select>
                </FormControl>

                <FormControl fullWidth size="small">
                  <InputLabel>Session</InputLabel>
                  <Select label="Session" value={editSessionCode} onChange={(e) => {
                    const code = e.target.value;
                    setEditSessionCode(code);
                    const sess = (selected?.sessions || []).find((x: any) => (x.sessionCode || x.session) === code);
                    const nextDate = sess?.examDate ? toDateKey(sess.examDate) : editExamDate;
                    if (sess?.examDate) setEditExamDate(nextDate);
                    if (editAssignment) {
                      setEditTeachersLoading(true);
                      void getAvailableInvigilatorTeachers({ examinationListId: editAssignment.examinationListId, examDate: nextDate, session: (sess?.session || editAssignment.session) as any, sessionCode: code })
                        .then((rows) => {
                          const current = { id: editAssignment.teacherUserId, name: editAssignment.teacherName, email: editAssignment.teacherEmail || null };
                          setEditAvailableTeachers(rows.some((r) => r.id === current.id) ? rows : [current, ...rows]);
                        })
                        .catch(() => setEditAvailableTeachers([{ id: editAssignment.teacherUserId, name: editAssignment.teacherName, email: editAssignment.teacherEmail || null }]))
                        .finally(() => setEditTeachersLoading(false));
                    }
                  }} disabled={editSaving}>
                    {(selected?.sessions || []).map((sess: any) => {
                      const code = sess.sessionCode || sess.session;
                      return <MenuItem key={`${sess.examDate}-${code}`} value={code}>{toDateKey(sess.examDate)} · {sess.sessionName || (sess.session === 'MORNING' ? 'Morning' : 'Afternoon')}{sess.startTime ? ` (${sess.startTime}-${sess.endTime || ''})` : ''}</MenuItem>;
                    })}
                  </Select>
                </FormControl>
              </Box>

              <Alert severity="warning" variant="outlined" sx={{ borderRadius: 2, fontSize: '0.78rem' }}>
                Selecting a different free teacher moves this assignment automatically. Room/session changes can be saved with the button below.
              </Alert>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0', bgcolor: '#fff', gap: 1 }}>
          <Button onClick={() => setEditOpen(false)} disabled={editSaving} sx={{ textTransform: 'none', color: '#475569' }}>Close</Button>
          <Button variant="contained" disabled={!editTeacherId || !editRoomId || !editSessionCode || editSaving} onClick={() => void saveReplacement()} sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 2, px: 2.5 }}>{editSaving ? 'Saving...' : 'Save Room/Session'}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={moveOpen} onClose={() => !moveSaving && setMoveOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
        <DialogTitle sx={{ px: 3, py: 2.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '1.1rem' }}>Move Invigilator</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mt: 0.25 }}>Move this invigilator to another room and/or exam session.</Typography>
        </DialogTitle>
        <DialogContent sx={{ px: 3, py: 3, bgcolor: '#f8fafc' }}>
          {moveAssignment ? (
            <Stack spacing={2}>
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                <b>{moveAssignment.teacherName}</b> · {toDateKey(moveAssignment.examDate)} · {sessionNameOf(moveAssignment)}
              </Alert>
              <FormControl fullWidth size="small">
                <InputLabel>Target room</InputLabel>
                <Select label="Target room" value={moveRoomId} onChange={(e) => setMoveRoomId(e.target.value)} disabled={moveSaving}>
                  {(selected?.rooms || []).map((r: any) => (
                    <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth size="small">
                <InputLabel>Target session</InputLabel>
                <Select label="Target session" value={moveSessionCode} onChange={(e) => {
                  const code = e.target.value;
                  setMoveSessionCode(code);
                  const sess = (selected?.sessions || []).find((x: any) => (x.sessionCode || x.session) === code);
                  if (sess?.examDate) setMoveExamDate(toDateKey(sess.examDate));
                }} disabled={moveSaving}>
                  {(selected?.sessions || []).map((sess: any) => {
                    const code = sess.sessionCode || sess.session;
                    return <MenuItem key={`${sess.examDate}-${code}`} value={code}>{toDateKey(sess.examDate)} · {sess.sessionName || (sess.session === 'MORNING' ? 'Morning' : 'Afternoon')}{sess.startTime ? ` (${sess.startTime}-${sess.endTime || ''})` : ''}</MenuItem>;
                  })}
                </Select>
              </FormControl>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0', bgcolor: '#fff', gap: 1 }}>
          <Button onClick={() => setMoveOpen(false)} disabled={moveSaving} sx={{ textTransform: 'none', color: '#475569' }}>Cancel</Button>
          <Button variant="contained" disabled={!moveRoomId || !moveSessionCode || moveSaving} onClick={() => void submitMoveInvigilator()} sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 2, px: 2.5 }}>{moveSaving ? 'Moving...' : 'Move Invigilator'}</Button>
        </DialogActions>
      </Dialog>

            <Dialog open={addInvigOpen} onClose={() => !addInvigLoading && setAddInvigOpen(false)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}>
        <DialogTitle sx={{ px: 3, py: 2.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#fff' }}>
          <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '1.1rem' }}>Add Invigilator</Typography>
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', mt: 0.25 }}>Add another invigilator to this room/session. Only teachers not occupied in this session are listed.</Typography>
        </DialogTitle>
        <DialogContent sx={{ px: 3, py: 3, bgcolor: '#f8fafc' }}>
          {addInvigCtx ? (
            <Stack spacing={2}>
              <Alert severity="info">{addInvigCtx.roomName} · {addInvigCtx.examDate} · {addInvigCtx.sessionName}</Alert>
              <FormControl fullWidth size="small">
                <InputLabel>Available teacher</InputLabel>
                <Select label="Available teacher" value={addInvigTeacherId} onChange={(e) => setAddInvigTeacherId(e.target.value)} disabled={addInvigLoading}>
                  <MenuItem value="">Select teacher...</MenuItem>
                  {availableInvigilators.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}{t.email ? ` (${t.email})` : ''}</MenuItem>)}
                </Select>
              </FormControl>
              {!addInvigLoading && availableInvigilators.length === 0 ? <Alert severity="warning">No available teachers for this session (all are occupied or inactive).</Alert> : null}
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, borderTop: '1px solid #e2e8f0', bgcolor: '#fff', gap: 1 }}>
          <Button onClick={() => setAddInvigOpen(false)} disabled={addInvigLoading} sx={{ textTransform: 'none', color: '#475569' }}>Cancel</Button>
          <Button variant="contained" disabled={!addInvigTeacherId || addInvigLoading} onClick={() => void submitAddInvigilator()} sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 2, px: 2.5 }}>{addInvigLoading ? 'Saving...' : 'Add Invigilator'}</Button>
        </DialogActions>
      </Dialog>
      </>
      )}
    </Box>
  );
}
