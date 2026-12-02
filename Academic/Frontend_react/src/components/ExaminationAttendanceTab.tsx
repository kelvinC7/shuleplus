// @ts-nocheck - MUI9 Stack/TextField overload typing; runtime-correct
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  IconButton,
  InputAdornment,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import EditCalendarOutlinedIcon from '@mui/icons-material/EditCalendarOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import SyncOutlinedIcon from '@mui/icons-material/SyncOutlined';
import CloudOffOutlinedIcon from '@mui/icons-material/CloudOffOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import HowToRegOutlinedIcon from '@mui/icons-material/HowToRegOutlined';
import PersonOffOutlinedIcon from '@mui/icons-material/PersonOffOutlined';
import PendingActionsOutlinedIcon from '@mui/icons-material/PendingActionsOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ManualExaminationAttendanceDialog from '@/components/ManualExaminationAttendanceDialog';
import { getExaminationAttendanceOverview, type ExaminationAttendanceOverview } from '@/services/api';
import { flushAttendanceQueue, getAttendanceQueue, subscribeAttendanceQueue } from '@/lib/exam-attendance-offline';

const NAVY = '#000435';

function toDateKey(value?: string | null) {
  if (!value) return '';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(value).slice(0, 10);
}

function fmtDate(value?: string | null) {
  const k = toDateKey(value);
  if (!k) return '—';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtTime(value?: string | null) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

const STATUS_STYLES: Record<string, { label: string; color: string; bg: string; border: string }> = {
  NOT_STARTED: { label: 'Not Started', color: '#64748b', bg: '#f1f5f9', border: '#e2e8f0' },
  IN_PROGRESS: { label: 'In Progress', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  COMPLETED: { label: 'Completed', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  NOT_DONE: { label: 'Not Done', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
};

const RECORD_STYLES: Record<string, { label: string; color: string; bg: string; border: string }> = {
  PRESENT: { label: 'Present', color: '#047857', bg: '#ecfdf5', border: '#a7f3d0' },
  ABSENT: { label: 'Absent', color: '#b91c1c', bg: '#fef2f2', border: '#fecaca' },
  LATE: { label: 'Late', color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
  EXCUSED: { label: 'Excused', color: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
  NOT_CHECKED: { label: 'Not Checked', color: '#b45309', bg: '#fff7ed', border: '#fed7aa' },
};

function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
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

function StatCard({ label, value, icon, tone }: { label: string; value: number | string; icon: React.ReactNode; tone: string }) {
  return (
    <Paper elevation={0} sx={{ p: 1.5, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#fff', flex: 1, minWidth: 140 }}>
      <Stack direction="row" spacing={1.1} alignItems="center">
        <Box sx={{ width: 34, height: 34, borderRadius: 1.75, bgcolor: `${tone}18`, color: tone, display: 'grid', placeItems: 'center' }}>{icon}</Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: '1.15rem', fontWeight: 800, color: NAVY, lineHeight: 1.1 }}>{value}</Typography>
          <Typography noWrap sx={{ fontSize: '0.66rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

function StatusChip({ status }: { status: string }) {
  const s = STATUS_STYLES[status] || STATUS_STYLES.NOT_STARTED;
  return <Chip size="small" label={s.label} sx={{ bgcolor: s.bg, color: s.color, border: `1px solid ${s.border}`, fontWeight: 700, fontSize: '0.66rem' }} />;
}

function MiniStat({ label, value, color, bg }: { label: string; value: number | string; color: string; bg: string }) {
  return (
    <Box sx={{ px: 1.1, py: 0.8, borderRadius: 1.75, bgcolor: bg, minWidth: 0 }}>
      <Typography sx={{ fontSize: '0.6rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b' }}>{label}</Typography>
      <Typography sx={{ fontSize: '1rem', fontWeight: 800, color, lineHeight: 1.1 }}>{value}</Typography>
    </Box>
  );
}

function CellChip({ cell }: { cell: any }) {
  if (!cell || !cell.expected) return <Typography sx={{ fontSize: '0.74rem', color: '#cbd5e1', textAlign: 'center' }}>—</Typography>;
  const s = RECORD_STYLES[cell.status] || RECORD_STYLES.NOT_CHECKED;
  return (
    <Tooltip title={cell.markedByName ? `${cell.markedByName}${cell.markedAt ? ` · ${fmtTime(cell.markedAt)}` : ''}` : ''}>
      <Chip size="small" label={s.label} sx={{ bgcolor: s.bg, color: s.color, border: `1px solid ${s.border}`, fontWeight: 700, fontSize: '0.62rem', height: 20 }} />
    </Tooltip>
  );
}

export default function ExaminationAttendanceTab({ examinationListId, initialRoomId }: { examinationListId: string; initialRoomId?: string }) {
  const [view, setView] = useState<'monitoring' | 'register'>('monitoring');
  const [data, setData] = useState<ExaminationAttendanceOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [live, setLive] = useState(true);
  const [manualOpen, setManualOpen] = useState(false);
  const [queueCount, setQueueCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const timer = useRef<number | null>(null);

  // Monitoring filters
  const [dateFilter, setDateFilter] = useState('');
  const [sessionFilter, setSessionFilter] = useState('');
  const [roomFilter, setRoomFilter] = useState(initialRoomId || '');
  const [classFilter, setClassFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  // Register filters
  const [regClass, setRegClass] = useState('');
  const [regRoom, setRegRoom] = useState(initialRoomId || '');
  const [regSearch, setRegSearch] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  const load = useCallback(async (silent = false) => {
    if (!examinationListId) return;
    if (!silent) setLoading(true);
    setError('');
    try {
      const res = await getExaminationAttendanceOverview({
        examinationListId,
        date: dateFilter || undefined,
        sessionCode: sessionFilter || undefined,
        roomId: roomFilter || undefined,
        classId: classFilter || undefined,
      });
      setData(res);
      setLastUpdated(new Date());
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load attendance');
      if (!silent) setData(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [examinationListId, dateFilter, sessionFilter, roomFilter, classFilter]);

  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [examinationListId]);

  useEffect(() => {
    setRoomFilter(initialRoomId || '');
    setRegRoom(initialRoomId || '');
    setPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoomId]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateFilter, sessionFilter, roomFilter, classFilter]);

  // Live polling
  useEffect(() => {
    if (!live) return;
    timer.current = window.setInterval(() => { void load(true); }, 15000);
    return () => { if (timer.current) window.clearInterval(timer.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, load]);

  // Offline queue count + auto-sync
  useEffect(() => {
    const update = () => setQueueCount(getAttendanceQueue().length);
    update();
    const unsubscribe = subscribeAttendanceQueue(update);
    const sync = async () => {
      if (getAttendanceQueue().length === 0) return;
      setSyncing(true);
      try {
        const res = await flushAttendanceQueue();
        if (res.synced > 0) {
          await load(true);
        }
      } finally {
        setSyncing(false);
        update();
      }
    };
    window.addEventListener('online', sync);
    if (navigator.onLine) void sync();
    return () => { unsubscribe(); window.removeEventListener('online', sync); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [examinationListId]);

  const monitoringRows = useMemo(() => {
    const rows = data?.monitoring?.rows || [];
    return rows.filter((r) => !statusFilter || r.status === statusFilter);
  }, [data, statusFilter]);

  const monitoringSummary = useMemo(() => {
    const acc = { expected: 0, present: 0, absent: 0, excused: 0, notChecked: 0, rooms: new Set<string>(), counts: { NOT_STARTED: 0, IN_PROGRESS: 0, COMPLETED: 0, NOT_DONE: 0 } as Record<string, number> };
    for (const r of monitoringRows) {
      acc.expected += r.expected; acc.present += r.present; acc.absent += r.absent; acc.excused += r.excused; acc.notChecked += r.notChecked;
      acc.rooms.add(r.roomId);
      acc.counts[r.status] = (acc.counts[r.status] || 0) + 1;
    }
    const completion = acc.expected ? Math.round(((acc.expected - acc.notChecked) / acc.expected) * 100) : 0;
    return { ...acc, completion, roomCount: acc.rooms.size };
  }, [monitoringRows]);

  const registerStudents = useMemo(() => {
    let rows = data?.register?.students || [];
    if (regClass) rows = rows.filter((s) => s.className === regClass || s.classId === regClass);
    if (regRoom) rows = rows.filter((s) => s.roomId === regRoom);
    const q = regSearch.trim().toLowerCase();
    if (q) rows = rows.filter((s) => `${s.studentName} ${s.studentCode || ''} ${s.className} ${s.roomName}`.toLowerCase().includes(q));
    return rows;
  }, [data, regClass, regRoom, regSearch]);

  const registerSummary = useMemo(() => {
    return registerStudents.reduce((acc, s) => ({
      expected: acc.expected + s.summary.expected,
      checked: acc.checked + s.summary.checked,
      notChecked: acc.notChecked + s.summary.notChecked,
      present: acc.present + s.summary.present,
      absent: acc.absent + s.summary.absent,
      excused: acc.excused + s.summary.excused,
      late: acc.late + s.summary.late,
    }), { expected: 0, checked: 0, notChecked: 0, present: 0, absent: 0, excused: 0, late: 0 });
  }, [registerStudents]);

  const pagedStudents = useMemo(
    () => registerStudents.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage),
    [registerStudents, page, rowsPerPage],
  );

  const columns = data?.columns || [];

  function exportRegisterPdf() {
    if (!registerStudents.length) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 22;
    const list = data?.list;
    doc.setFillColor(0, 4, 53);
    doc.rect(0, 0, pageWidth, 66, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Examination Attendance Register', margin, 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      [list?.examinationName, list?.examinationCode, list?.academicYear, list?.term, regClass || 'All classes', regRoom ? (data?.filters.rooms.find((r) => r.id === regRoom)?.roomName || '') : 'All rooms']
        .filter(Boolean).join('  •  '),
      margin, 43,
    );
    doc.text(`${registerStudents.length} students  •  ${columns.length} sessions`, margin, 56);
    doc.text(new Date().toLocaleString(), pageWidth - margin, 56, { align: 'right' });

    const fontSize = Math.max(4.6, Math.min(7.4, 8.6 - columns.length * 0.14));
    const head = [['#', 'Student', 'Code', 'Class', 'Room', ...columns.map((c) => `${c.date}\n${c.sessionName}`), 'P', 'A', 'E']];
    const body = registerStudents.map((s, idx) => [
      idx + 1,
      s.studentName,
      s.studentCode || '—',
      s.className,
      s.roomName,
      ...columns.map((c) => {
        const cell = s.cells[c.key];
        if (!cell || !cell.expected) return '—';
        return RECORD_STYLES[cell.status]?.label || 'Not Checked';
      }),
      s.summary.present,
      s.summary.absent,
      s.summary.excused,
    ]);

    autoTable(doc, {
      startY: 78,
      head,
      body,
      theme: 'grid',
      styles: { fontSize, cellPadding: 3, valign: 'middle', overflow: 'linebreak', textColor: [30, 41, 59] },
      headStyles: { fillColor: [0, 4, 53], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize },
      columnStyles: { 0: { cellWidth: 18 }, 1: { cellWidth: 78 }, 2: { cellWidth: 46 }, 3: { cellWidth: 54 }, 4: { cellWidth: 48 }, [5 + columns.length]: { cellWidth: 18 }, [6 + columns.length]: { cellWidth: 18 }, [7 + columns.length]: { cellWidth: 18 } },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: margin, right: margin, bottom: 42 },
      didParseCell: (d: any) => {
        if (d.section !== 'body') return;
        const raw = String(d.cell.raw || '');
        if (raw === 'Present') d.cell.styles.textColor = [4, 120, 87];
        else if (raw === 'Absent') d.cell.styles.textColor = [185, 28, 28];
        else if (raw === 'Excused') d.cell.styles.textColor = [29, 78, 216];
        else if (raw === 'Late') d.cell.styles.textColor = [180, 83, 9];
        else if (raw === 'Not Checked') d.cell.styles.textColor = [180, 83, 9];
      },
      didDrawPage: (d: any) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Shule+ Academic — Examination Attendance Register', margin, pageHeight - 16);
        doc.text(`Page ${d.pageNumber}`, pageWidth - margin, pageHeight - 16, { align: 'right' });
      },
    });

    const sigY = (doc as any).lastAutoTable?.finalY || 120;
    const pageHeight = doc.internal.pageSize.getHeight();
    let y = sigY + 26;
    if (y > pageHeight - 60) { doc.addPage(); y = 60; }
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(8.5);
    doc.text('Invigilator Signature: ______________________', margin, y);
    doc.text('Examination Officer: ______________________', pageWidth / 2, y);
    doc.text('Date: ______________', pageWidth - margin - 120, y);

    const safe = ['attendance-register', data?.list?.examinationCode, list?.academicYear, list?.term].filter(Boolean).join('-').replace(/[^a-z0-9_-]+/gi, '_');
    doc.save(`examination-${safe || 'attendance'}.pdf`);
  }

  function exportRegisterCsv() {
    const head = ['#', 'Student', 'Code', 'Class', 'Room', ...columns.map((c) => `${c.date} ${c.sessionName}`), 'Present', 'Absent', 'Late', 'Excused', 'Not Checked'];
    const body = registerStudents.map((s, idx) => [
      idx + 1,
      s.studentName,
      s.studentCode || '',
      s.className,
      s.roomName,
      ...columns.map((c) => {
        const cell = s.cells[c.key];
        if (!cell || !cell.expected) return '—';
        return RECORD_STYLES[cell.status]?.label || 'Not Checked';
      }),
      s.summary.present, s.summary.absent, s.summary.late, s.summary.excused, s.summary.notChecked,
    ]);
    downloadCsv(`examination-attendance-${Date.now()}.csv`, [head, ...body]);
  }

  return (
    <Box sx={{ px: { xs: 1.5, sm: 2.5 }, py: 2, bgcolor: '#f8fafc' }}>
      {queueCount > 0 ? (
        <Alert
          severity="warning"
          icon={<CloudOffOutlinedIcon />}
          sx={{ mb: 1.5, borderRadius: 2 }}
          action={
            <Button size="small" color="inherit" startIcon={<SyncOutlinedIcon />} disabled={syncing} onClick={async () => { setSyncing(true); try { const r = await flushAttendanceQueue(); setQueueCount(getAttendanceQueue().length); if (r.synced) await load(true); } finally { setSyncing(false); } }}>
              {syncing ? 'Syncing…' : 'Sync now'}
            </Button>
          }
        >
          {queueCount} attendance submission{queueCount === 1 ? '' : 's'} waiting to sync from this device. They will upload automatically when you are back online.
        </Alert>
      ) : null}

      <Paper elevation={0} sx={{ p: 1.5, mb: 1.5, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#fff' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.25} justifyContent="space-between" alignItems={{ md: 'center' }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography sx={{ fontWeight: 800, color: NAVY }}>Examination Attendance</Typography>
            {lastUpdated ? <Chip size="small" variant="outlined" label={`Updated ${lastUpdated.toLocaleTimeString()}`} sx={{ fontSize: '0.66rem' }} /> : null}
            <Chip
              size="small"
              label={live ? 'Live' : 'Paused'}
              color={live ? 'success' : 'default'}
              onClick={() => setLive((v) => !v)}
              sx={{ fontSize: '0.66rem', fontWeight: 700, cursor: 'pointer' }}
            />
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button size="small" variant="outlined" startIcon={<RefreshOutlinedIcon />} onClick={() => void load()} disabled={loading} sx={{ textTransform: 'none', borderRadius: 1.5, fontWeight: 600 }}>Refresh</Button>
            <Button size="small" variant="contained" startIcon={<EditCalendarOutlinedIcon />} onClick={() => setManualOpen(true)} sx={{ textTransform: 'none', borderRadius: 1.5, fontWeight: 700, bgcolor: NAVY }}>Manual Attendance</Button>
            <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={exportRegisterPdf} disabled={!registerStudents.length} sx={{ textTransform: 'none', borderRadius: 1.5, fontWeight: 600 }}>PDF</Button>
            <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={exportRegisterCsv} disabled={!registerStudents.length} sx={{ textTransform: 'none', borderRadius: 1.5, fontWeight: 600 }}>Excel</Button>
          </Stack>
        </Stack>
        <Tabs value={view} onChange={(_, v) => setView(v)} sx={{ mt: 1, minHeight: 38, '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, minHeight: 38 }, '& .Mui-selected': { color: NAVY }, '& .MuiTabs-indicator': { bgcolor: NAVY } }}>
          <Tab value="monitoring" label="Attendance Monitoring" />
          <Tab value="register" label="Attendance Register" />
        </Tabs>
      </Paper>

      {loading && !data ? <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : null}
      {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}

      {data && view === 'monitoring' ? (
        <Stack spacing={1.5}>
          <Paper elevation={0} sx={{ p: 1.5, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#fff' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(5, 1fr)' }, gap: 1.1 }}>
              <FormControl size="small"><InputLabel>Date</InputLabel>
                <Select label="Date" value={dateFilter} onChange={(e) => { setDateFilter(e.target.value); setPage(0); }}>
                  <MenuItem value="">All dates</MenuItem>
                  {(data.filters.dates || []).map((d) => <MenuItem key={d} value={d}>{fmtDate(d)}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small"><InputLabel>Session</InputLabel>
                <Select label="Session" value={sessionFilter} onChange={(e) => setSessionFilter(e.target.value)}>
                  <MenuItem value="">All sessions</MenuItem>
                  {(data.filters.sessions || []).map((s) => <MenuItem key={s.code} value={s.code}>{s.name}{s.startTime ? ` · ${s.startTime}` : ''}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small"><InputLabel>Room</InputLabel>
                <Select label="Room" value={roomFilter} onChange={(e) => setRoomFilter(e.target.value)}>
                  <MenuItem value="">All rooms</MenuItem>
                  {(data.filters.rooms || []).map((r) => <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small"><InputLabel>Class</InputLabel>
                <Select label="Class" value={classFilter} onChange={(e) => setClassFilter(e.target.value)}>
                  <MenuItem value="">All classes</MenuItem>
                  {(data.filters.classes || []).map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small"><InputLabel>Status</InputLabel>
                <Select label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <MenuItem value="">All statuses</MenuItem>
                  <MenuItem value="NOT_STARTED">Not Started</MenuItem>
                  <MenuItem value="IN_PROGRESS">In Progress</MenuItem>
                  <MenuItem value="COMPLETED">Completed</MenuItem>
                  <MenuItem value="NOT_DONE">Not Done</MenuItem>
                </Select>
              </FormControl>
            </Box>
          </Paper>

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.1} flexWrap="wrap" useFlexGap>
            <StatCard label="Expected" value={monitoringSummary.expected} icon={<GroupsOutlinedIcon />} tone="#2563eb" />
            <StatCard label="Present" value={monitoringSummary.present} icon={<HowToRegOutlinedIcon />} tone="#059669" />
            <StatCard label="Absent" value={monitoringSummary.absent} icon={<PersonOffOutlinedIcon />} tone="#dc2626" />
            <StatCard label="Not Checked" value={monitoringSummary.notChecked} icon={<PendingActionsOutlinedIcon />} tone="#d97706" />
            <StatCard label="Completion" value={`${monitoringSummary.completion}%`} icon={<CheckCircleOutlinedIcon />} tone="#7c3aed" />
          </Stack>

          <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
            <Chip size="small" label={`Not Started: ${monitoringSummary.counts.NOT_STARTED}`} sx={{ bgcolor: '#f1f5f9', fontWeight: 700 }} />
            <Chip size="small" label={`In Progress: ${monitoringSummary.counts.IN_PROGRESS}`} sx={{ bgcolor: '#fffbeb', color: '#b45309', fontWeight: 700 }} />
            <Chip size="small" label={`Completed: ${monitoringSummary.counts.COMPLETED}`} sx={{ bgcolor: '#ecfdf5', color: '#047857', fontWeight: 700 }} />
            <Chip size="small" label={`Not Done: ${monitoringSummary.counts.NOT_DONE}`} sx={{ bgcolor: '#fef2f2', color: '#b91c1c', fontWeight: 700 }} />
            <Chip size="small" variant="outlined" label={`${monitoringSummary.roomCount} rooms`} />
          </Stack>

          <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5, overflow: 'hidden', bgcolor: '#fff' }}>
            <Box sx={{ px: 2, py: 1.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
              <Box>
                <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.92rem' }}>Room &amp; Session Progress</Typography>
                <Typography sx={{ fontSize: '0.74rem', color: '#64748b' }}>Live status for each room and session.</Typography>
              </Box>
              <Chip size="small" variant="outlined" label={`${monitoringRows.length} rows`} sx={{ fontWeight: 700, bgcolor: '#fff' }} />
            </Box>
            {monitoringRows.length === 0 ? (
              <Box sx={{ py: 6, textAlign: 'center', color: '#64748b', fontSize: '0.86rem' }}>No monitoring rows for the selected filters.</Box>
            ) : (
              <Stack spacing={1} sx={{ p: { xs: 1, sm: 1.5 }, maxHeight: 560, overflowY: 'auto' }}>
                {monitoringRows.map((r) => {
                  const shownClasses = (r.classNames || []).slice(0, 5);
                  const extraClasses = (r.classNames || []).length - shownClasses.length;
                  return (
                    <Paper key={r.key} variant="outlined" sx={{ p: { xs: 1.1, sm: 1.4 }, borderRadius: 2, borderColor: r.status === 'NOT_DONE' ? '#fecaca' : r.status === 'IN_PROGRESS' ? '#fde68a' : '#e2e8f0' }}>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={0.75} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }}>
                        <Box sx={{ minWidth: 0 }}>
                          <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                            <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.84rem' }}>{fmtDate(r.date)}</Typography>
                            <Chip size="small" label={r.sessionName} sx={{ bgcolor: '#eef2ff', color: '#3730a3', fontWeight: 700, fontSize: '0.64rem', height: 20 }} />
                            <Chip size="small" variant="outlined" label={r.roomName} sx={{ fontSize: '0.64rem', height: 20 }} />
                          </Stack>
                          {r.startTime ? <Typography sx={{ fontSize: '0.66rem', color: '#94a3b8', mt: 0.2 }}>{r.startTime} - {r.endTime}</Typography> : null}
                          <Stack direction="row" spacing={0.4} flexWrap="wrap" useFlexGap sx={{ mt: 0.6 }}>
                            {shownClasses.map((c) => <Chip key={c} size="small" variant="outlined" label={c} sx={{ fontSize: '0.6rem', height: 19, color: '#475569', borderColor: '#e2e8f0' }} />)}
                            {extraClasses > 0 ? <Chip size="small" label={`+${extraClasses}`} sx={{ fontSize: '0.6rem', height: 19, fontWeight: 700 }} /> : null}
                          </Stack>
                        </Box>
                        <StatusChip status={r.status} />
                      </Stack>
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', sm: 'repeat(4, minmax(0, 1fr))' }, gap: 0.75, mt: 1 }}>
                        <MiniStat label="Expected" value={r.expected} color="#1d4ed8" bg="#eff6ff" />
                        <MiniStat label="Present" value={r.present} color="#047857" bg="#ecfdf5" />
                        <MiniStat label="Absent" value={r.absent} color="#b91c1c" bg="#fef2f2" />
                        <MiniStat label="Not checked" value={r.notChecked} color="#b45309" bg="#fffbeb" />
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                        <Typography sx={{ fontSize: '0.64rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Completion</Typography>
                        <LinearProgress variant="determinate" value={r.completion} sx={{ flex: 1, height: 7, borderRadius: 999, bgcolor: '#e2e8f0', '& .MuiLinearProgress-bar': { borderRadius: 999, bgcolor: r.completion >= 100 ? '#059669' : r.completion > 0 ? '#f59e0b' : '#cbd5e1' } }} />
                        <Typography sx={{ fontSize: '0.72rem', fontWeight: 800, color: '#334155', minWidth: 34, textAlign: 'right' }}>{r.completion}%</Typography>
                      </Stack>
                    </Paper>
                  );
                })}
              </Stack>
            )}
          </Paper>

          <Paper elevation={0} sx={{ p: 2, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#fff' }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.25 }}>
              <Typography sx={{ fontWeight: 800, color: NAVY }}>Recent Check-ins</Typography>
              <Chip size="small" label={`${data.recentCheckIns.length} latest`} sx={{ fontWeight: 700 }} />
            </Stack>
            {data.recentCheckIns.length === 0 ? (
              <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>No check-ins recorded yet.</Typography>
            ) : (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '1fr 1fr 1fr' }, gap: 1 }}>
                {data.recentCheckIns.slice(0, 18).map((c) => {
                  const s = RECORD_STYLES[c.status] || RECORD_STYLES.NOT_CHECKED;
                  return (
                    <Box key={c.id} sx={{ p: 1.1, borderRadius: 2, border: '1px solid #e2e8f0', bgcolor: '#fbfdff' }}>
                      <Stack direction="row" justifyContent="space-between" spacing={1} alignItems="center">
                        <Box sx={{ minWidth: 0 }}>
                          <Typography noWrap sx={{ fontSize: '0.8rem', fontWeight: 700, color: NAVY }}>{c.studentName}</Typography>
                          <Typography noWrap sx={{ fontSize: '0.68rem', color: '#64748b' }}>{c.studentCode || '—'} · {c.className || '—'} · {c.roomName}</Typography>
                        </Box>
                        <Chip size="small" label={s.label} sx={{ bgcolor: s.bg, color: s.color, border: `1px solid ${s.border}`, fontWeight: 700, fontSize: '0.62rem', height: 20 }} />
                      </Stack>
                      <Typography sx={{ mt: 0.5, fontSize: '0.66rem', color: '#94a3b8' }}>
                        {fmtDate(c.examDate)} · {c.sessionName} · {fmtTime(c.markedAt)}{c.markedByName ? ` · ${c.markedByName}` : ''}
                      </Typography>
                    </Box>
                  );
                })}
              </Box>
            )}
          </Paper>
        </Stack>
      ) : null}

      {data && view === 'register' ? (
        <Stack spacing={1.5}>
          <Paper elevation={0} sx={{ p: 1.5, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#fff' }}>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 2fr' }, gap: 1.1 }}>
              <FormControl size="small"><InputLabel>Class</InputLabel>
                <Select label="Class" value={regClass} onChange={(e) => { setRegClass(e.target.value); setPage(0); }}>
                  <MenuItem value="">All classes</MenuItem>
                  {(data.filters.classes || []).map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small"><InputLabel>Room</InputLabel>
                <Select label="Room" value={regRoom} onChange={(e) => { setRegRoom(e.target.value); setPage(0); }}>
                  <MenuItem value="">All rooms</MenuItem>
                  {(data.filters.rooms || []).map((r) => <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>)}
                </Select>
              </FormControl>
              <TextField
                size="small"
                placeholder="Search student name, code, class or room…"
                value={regSearch}
                onChange={(e) => { setRegSearch(e.target.value); setPage(0); }}
                InputProps={{ startAdornment: <InputAdornment position="start"><SearchOutlinedIcon fontSize="small" /></InputAdornment> }}
              />
            </Box>
          </Paper>

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.1} flexWrap="wrap" useFlexGap>
            <StatCard label="Students" value={registerStudents.length} icon={<GroupsOutlinedIcon />} tone="#2563eb" />
            <StatCard label="Expected checks" value={registerSummary.expected} icon={<PendingActionsOutlinedIcon />} tone="#7c3aed" />
            <StatCard label="Present" value={registerSummary.present} icon={<HowToRegOutlinedIcon />} tone="#059669" />
            <StatCard label="Absent" value={registerSummary.absent} icon={<PersonOffOutlinedIcon />} tone="#dc2626" />
            <StatCard label="Excused" value={registerSummary.excused} icon={<CheckCircleOutlinedIcon />} tone="#1d4ed8" />
            <StatCard label="Not Checked" value={registerSummary.notChecked} icon={<PendingActionsOutlinedIcon />} tone="#d97706" />
          </Stack>

          <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5, overflow: 'hidden' }}>
            <TableContainer sx={{ maxHeight: 620 }}>
              <Table size="small" stickyHeader sx={{ minWidth: Math.max(760, 430 + columns.length * 86) }}>
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', bgcolor: '#f8fafc', position: 'sticky', left: 0, zIndex: 4, minWidth: 200 }}>Student</TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', bgcolor: '#f8fafc', whiteSpace: 'nowrap' }}>Class</TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', bgcolor: '#f8fafc', whiteSpace: 'nowrap' }}>Room</TableCell>
                    {columns.map((c) => (
                      <TableCell key={c.key} sx={{ fontWeight: 800, fontSize: '0.62rem', textTransform: 'uppercase', bgcolor: '#f8fafc', whiteSpace: 'nowrap', textAlign: 'center' }}>
                        {new Date(c.date).toLocaleDateString(undefined, { day: '2-digit', month: 'short' })}
                        <br />
                        <span style={{ color: '#94a3b8' }}>{c.sessionName}</span>
                      </TableCell>
                    ))}
                    {['P', 'A', 'E', 'NC'].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.62rem', bgcolor: '#f8fafc', textAlign: 'center' }}>{h}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pagedStudents.length === 0 ? (
                    <TableRow><TableCell colSpan={4 + columns.length + 4} sx={{ py: 5, textAlign: 'center', color: '#64748b' }}>No students for the selected filters.</TableCell></TableRow>
                  ) : pagedStudents.map((s) => (
                    <TableRow key={s.id} hover>
                      <TableCell sx={{ position: 'sticky', left: 0, bgcolor: '#fff', zIndex: 1, minWidth: 200 }}>
                        <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: NAVY }}>{s.studentName}</Typography>
                        <Typography sx={{ fontSize: '0.66rem', color: '#94a3b8' }}>{s.studentCode || '—'}</Typography>
                      </TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap', fontSize: '0.74rem' }}>{s.className}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap', fontSize: '0.74rem' }}>{s.roomName}</TableCell>
                      {columns.map((c) => (
                        <TableCell key={c.key} sx={{ textAlign: 'center', px: 0.5 }}>
                          <CellChip cell={s.cells[c.key]} />
                        </TableCell>
                      ))}
                      <TableCell sx={{ textAlign: 'center', fontWeight: 700, color: '#047857', fontSize: '0.74rem' }}>{s.summary.present}</TableCell>
                      <TableCell sx={{ textAlign: 'center', fontWeight: 700, color: '#b91c1c', fontSize: '0.74rem' }}>{s.summary.absent}</TableCell>
                      <TableCell sx={{ textAlign: 'center', fontWeight: 700, color: '#1d4ed8', fontSize: '0.74rem' }}>{s.summary.excused}</TableCell>
                      <TableCell sx={{ textAlign: 'center', fontWeight: 700, color: '#b45309', fontSize: '0.74rem' }}>{s.summary.notChecked}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={registerStudents.length}
              page={Math.min(page, Math.max(0, Math.ceil(registerStudents.length / rowsPerPage) - 1))}
              onPageChange={(_, p) => setPage(p)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
              rowsPerPageOptions={[10, 25, 50, 100]}
            />
          </Paper>

          <Typography sx={{ fontSize: '0.72rem', color: '#64748b' }}>
            Register legend: <b>—</b> class has no exam for that date/session · <b>Not Checked</b> attendance expected but not recorded · Present / Absent / Excused recorded by invigilator or manual override.
          </Typography>
        </Stack>
      ) : null}

      <ManualExaminationAttendanceDialog
        open={manualOpen}
        onClose={() => setManualOpen(false)}
        onSaved={() => { setManualOpen(false); setQueueCount(getAttendanceQueue().length); void load(true); }}
      />
    </Box>
  );
}
