// @ts-nocheck - MUI9 Stack/TextField overload typing; runtime-correct
import { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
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
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import MeetingRoomOutlinedIcon from '@mui/icons-material/MeetingRoomOutlined';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import { getExaminationRoomSummary, type ExaminationRoomSummary } from '@/services/api';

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
    <Paper elevation={0} sx={{ p: 1.75, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#fff', flex: 1, minWidth: 150 }}>
      <Stack direction="row" spacing={1.25} alignItems="center">
        <Box sx={{ width: 36, height: 36, borderRadius: 2, bgcolor: `${tone}18`, color: tone, display: 'grid', placeItems: 'center' }}>{icon}</Box>
        <Box>
          <Typography sx={{ fontSize: '1.2rem', fontWeight: 800, color: NAVY, lineHeight: 1.1 }}>{value}</Typography>
          <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</Typography>
        </Box>
      </Stack>
    </Paper>
  );
}

export default function ExaminationRoomSummaryTab({
  examTypes = [],
  lists = [],
  selectedExamTypeId = '',
  selectedListId = '',
}: {
  examTypes?: Array<{ id: string; name: string; academicYear: string; term: string }>;
  lists?: Array<{ id: string; listCode?: string | null; examinationName?: string | null; examinationTypeId?: string | null; academicYear: string; term: string }>;
  selectedExamTypeId?: string;
  selectedListId?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState<ExaminationRoomSummary | null>(null);
  const [dataScope, setDataScope] = useState('');
  const [viewMode, setViewMode] = useState<'room' | 'teacher'>('room');

  const [academicYear, setAcademicYear] = useState('');
  const [term, setTerm] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [roomId, setRoomId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'ASSIGNED' | 'UNASSIGNED' | 'CONFLICT'>('');
  const requestSequence = useRef(0);
  const scopeKey = `${selectedExamTypeId}|${selectedListId}`;
  const scopedData = dataScope === scopeKey ? data : null;

  const academicYears = useMemo(
    () => [...new Set((scopedData?.lists || []).map((list) => list.academicYear).filter(Boolean))].sort(),
    [scopedData?.lists],
  );
  const terms = useMemo(
    () => [...new Set((scopedData?.lists || []).map((list) => list.term).filter(Boolean))].sort(),
    [scopedData?.lists],
  );
  const selectedList = lists.find((list) => list.id === selectedListId) || scopedData?.lists.find((list) => list.id === selectedListId);
  const selectedTypeId = selectedExamTypeId || selectedList?.examinationTypeId || '';
  const selectedType = examTypes.find((type) => type.id === selectedTypeId);
  const hasScope = Boolean(selectedExamTypeId || selectedListId);
  const selectedListLabel = selectedList
    ? [selectedList.listCode, selectedList.examinationName].filter(Boolean).join(' · ')
    : '';
  const reportScope = [
    selectedType?.name,
    selectedListLabel,
    academicYear,
    term,
    fromDate && toDate ? `${fromDate} → ${toDate}` : fromDate || toDate,
  ].filter(Boolean).join('  •  ');

  async function load(overrides: Partial<{ academicYear: string; term: string; classId: string; roomId: string; fromDate: string; toDate: string }> = {}) {
    const requestId = ++requestSequence.current;
    if (!hasScope) {
      setLoading(false);
      setError('');
      setData(null);
      setDataScope('');
      return;
    }

    const filters = { academicYear, term, classId: classFilter, roomId, fromDate, toDate, ...overrides };
    setLoading(true);
    setError('');
    try {
      const res = await getExaminationRoomSummary({
        examinationListId: selectedListId || undefined,
        examinationTypeId: selectedExamTypeId || undefined,
        academicYear: filters.academicYear || undefined,
        term: filters.term || undefined,
        classId: filters.classId || undefined,
        roomId: filters.roomId || undefined,
        fromDate: filters.fromDate || undefined,
        toDate: filters.toDate || undefined,
      });
      if (requestId === requestSequence.current) {
        setData(res);
        setDataScope(scopeKey);
      }
    } catch (e: any) {
      if (requestId === requestSequence.current) {
        setError(e?.response?.data?.message || e?.message || 'Failed to load room summary');
        setData(null);
        setDataScope('');
      }
    } finally {
      if (requestId === requestSequence.current) setLoading(false);
    }
  }

  useEffect(() => {
    // Fetching a new scope is an async external synchronization.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => { requestSequence.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedExamTypeId, selectedListId]);

  const rows = useMemo(() => {
    const all = scopedData?.rows || [];
    if (!statusFilter) return all;
    if (statusFilter === 'ASSIGNED') return all.filter((r) => r.status === 'ASSIGNED');
    if (statusFilter === 'UNASSIGNED') return all.filter((r) => r.status === 'UNASSIGNED');
    return all.filter((r) => r.hasConflict);
  }, [scopedData, statusFilter]);

  const stats = scopedData?.stats;

  // Teacher-centric matrix: each teacher with every room they cover per date/session.
  const teacherColumns = useMemo(() => {
    const map = new Map<string, any>();
    for (const r of rows) {
      const key = `${r.date}|${r.sessionCode}`;
      if (!map.has(key)) map.set(key, { key, date: r.date, sessionCode: r.sessionCode, sessionName: r.sessionName, startTime: r.startTime, endTime: r.endTime });
    }
    return [...map.values()].sort((a: any, b: any) => a.date.localeCompare(b.date) || String(a.startTime).localeCompare(String(b.startTime)));
  }, [rows]);

  const teacherMatrix = useMemo(() => {
    const map = new Map<string, { teacherUserId: string; teacherName: string; cells: Map<string, string[]> }>();
    for (const r of rows) {
      for (const inv of r.invigilators) {
        const key = inv.teacherUserId;
        if (!map.has(key)) map.set(key, { teacherUserId: key, teacherName: inv.teacherName, cells: new Map() });
        const t = map.get(key)!;
        const ck = `${r.date}|${r.sessionCode}`;
        if (!t.cells.has(ck)) t.cells.set(ck, []);
        const label = `${r.roomName}${r.roomNumber ? ` (${r.roomNumber})` : ''}`;
        if (!t.cells.get(ck)!.includes(label)) t.cells.get(ck)!.push(label);
      }
    }
    return [...map.values()].sort((a, b) => a.teacherName.localeCompare(b.teacherName));
  }, [rows]);

  function exportTeacherPdf() {
    if (!teacherMatrix.length || !teacherColumns.length) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 24;
    doc.setFillColor(0, 4, 53);
    doc.rect(0, 0, pageWidth, 68, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Examination Invigilators — Teacher Assignments', margin, 28);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      reportScope || 'No examination selected',
      margin, 43,
    );
    doc.text(`${teacherMatrix.length} teachers  •  ${teacherColumns.length} sessions`, margin, 56);
    doc.text(new Date().toLocaleDateString(), pageWidth - margin, 56, { align: 'right' });

    const fontSize = Math.max(4.6, Math.min(7.4, 8.6 - teacherColumns.length * 0.12));
    autoTable(doc, {
      startY: 80,
      head: [['Teacher', ...teacherColumns.map((c: any) => `${c.date}\n${c.sessionName}`)]],
      body: teacherMatrix.map((t) => [
        t.teacherName,
        ...teacherColumns.map((c: any) => (t.cells.get(c.key) || []).join('\n') || '—'),
      ]),
      theme: 'grid',
      styles: { fontSize, cellPadding: 3, valign: 'middle', overflow: 'linebreak', textColor: [30, 41, 59] },
      headStyles: { fillColor: [0, 4, 53], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize },
      columnStyles: { 0: { cellWidth: 96, fontStyle: 'bold' } },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: margin, right: margin, bottom: 36 },
      didParseCell: (d: any) => {
        if (d.section === 'body' && d.column.index > 0) {
          const raw = String(d.cell.raw || '');
          if (raw.includes('\n')) d.cell.styles.textColor = [180, 83, 9];
        }
      },
      didDrawPage: (d: any) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Shule+ Academic — Teacher Assignments', margin, pageHeight - 15);
        doc.text(`Page ${d.pageNumber}`, pageWidth - margin, pageHeight - 15, { align: 'right' });
      },
    });
    const safe = ['teacher-assignments', selectedTypeId, selectedListId, academicYear, term].filter(Boolean).join('-').replace(/[^a-z0-9_-]+/gi, '_');
    doc.save(`examination-${safe || 'teacher-assignments'}.pdf`);
  }

  function exportTeacherCsv() {
    const head = ['Teacher', ...teacherColumns.map((c: any) => `${c.date} ${c.sessionName}`)];
    const body = teacherMatrix.map((t) => [t.teacherName, ...teacherColumns.map((c: any) => (t.cells.get(c.key) || []).join('; ') || '')]);
    downloadCsv(`examination-teacher-assignments-${Date.now()}.csv`, [head, ...body]);
  }

  function exportPdf() {
    if (!rows.length) return;
    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 26;
    doc.setFillColor(0, 4, 53);
    doc.rect(0, 0, pageWidth, 72, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Examination Invigilators — Room Summary', margin, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      reportScope || 'No examination selected',
      margin, 46,
    );
    doc.text(`${rows.length} room-session rows`, margin, 60);
    doc.text(new Date().toLocaleDateString(), pageWidth - margin, 60, { align: 'right' });

    autoTable(doc, {
      startY: 86,
      head: [['Date', 'Session', 'Room', 'Class(es)', 'Invigilator(s)', 'Status']],
      body: rows.map((r) => [
        fmtDate(r.date),
        `${r.sessionName}${r.startTime ? `\n${r.startTime}-${r.endTime || ''}` : ''}`,
        `${r.roomName}${r.roomNumber ? ` (${r.roomNumber})` : ''}`,
        (r.classNames || []).join(', ') || '—',
        r.invigilators.length ? r.invigilators.map((i) => i.teacherName).join(', ') : '— Unassigned',
        r.hasConflict ? 'Assigned · CONFLICT' : r.status === 'ASSIGNED' ? 'Assigned' : 'Unassigned',
      ]),
      theme: 'grid',
      styles: { fontSize: 7.6, cellPadding: 5, valign: 'middle', overflow: 'linebreak', textColor: [30, 41, 59] },
      headStyles: { fillColor: [0, 4, 53], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      columnStyles: { 0: { cellWidth: 96, fontStyle: 'bold' }, 1: { cellWidth: 92 }, 2: { cellWidth: 100 }, 5: { cellWidth: 92 } },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: margin, right: margin, bottom: 34 },
      didParseCell: (d: any) => {
        if (d.section === 'body') {
          const row = rows[d.row.index];
          if (row?.status === 'UNASSIGNED') d.cell.styles.textColor = [185, 28, 28];
          else if (row?.hasConflict) d.cell.styles.textColor = [180, 83, 9];
        }
      },
      didDrawPage: (d: any) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text('Generated by Shule+ Academic', margin, pageHeight - 15);
        doc.text(`Page ${d.pageNumber}`, pageWidth - margin, pageHeight - 15, { align: 'right' });
      },
    });
    const safe = ['room-summary', selectedTypeId, selectedListId, academicYear, term].filter(Boolean).join('-').replace(/[^a-z0-9_-]+/gi, '_');
    doc.save(`examination-${safe || 'room-summary'}.pdf`);
  }

  function exportCsv() {
    const head = ['Date', 'Session', 'Start', 'End', 'Room', 'Room Number', 'Class(es)', 'Invigilator(s)', 'Status', 'Conflict'];
    const body = rows.map((r) => [
      r.date,
      r.sessionName,
      r.startTime,
      r.endTime,
      r.roomName,
      r.roomNumber || '',
      (r.classNames || []).join('; '),
      r.invigilators.map((i) => i.teacherName).join('; '),
      r.status,
      r.hasConflict ? 'YES' : '',
    ]);
    downloadCsv(`examination-room-summary-${Date.now()}.csv`, [head, ...body]);
  }

  return (
    <Stack spacing={2}>
      <Paper elevation={0} sx={{ p: 2, border: '1px solid #e2e8f0', borderRadius: 3, bgcolor: '#f8fafc' }}>
        <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.5} justifyContent="space-between" alignItems={{ lg: 'center' }}>
          <Box>
            <Typography sx={{ fontWeight: 800, color: NAVY }}>Room Summary</Typography>
            <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>
              Room and teacher views are limited to the examination type or list selected above. Unassigned rooms and overlapping invigilators are flagged.
            </Typography>
            <Stack direction="row" spacing={0.75} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
              {selectedType ? <Chip size="small" color="primary" variant="outlined" label={selectedType.name} /> : null}
              {selectedListLabel ? <Chip size="small" color="primary" variant="outlined" label={selectedListLabel} /> : null}
            </Stack>
          </Box>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} disabled={viewMode === 'teacher' ? !teacherMatrix.length : !rows.length} onClick={viewMode === 'teacher' ? exportTeacherPdf : exportPdf} sx={{ textTransform: 'none', borderRadius: 1.5, fontWeight: 700, bgcolor: '#fff' }}>PDF</Button>
            <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} disabled={viewMode === 'teacher' ? !teacherMatrix.length : !rows.length} onClick={viewMode === 'teacher' ? exportTeacherCsv : exportCsv} sx={{ textTransform: 'none', borderRadius: 1.5, fontWeight: 700, bgcolor: '#fff' }}>Excel (CSV)</Button>
          </Stack>
        </Stack>

        <Tabs value={viewMode} onChange={(_, v) => setViewMode(v as 'room' | 'teacher')} sx={{ mt: 1, minHeight: 38, '& .MuiTab-root': { textTransform: 'none', fontWeight: 700, minHeight: 38 }, '& .Mui-selected': { color: NAVY }, '& .MuiTabs-indicator': { bgcolor: NAVY } }}>
          <Tab value="room" label="By Room" />
          <Tab value="teacher" label="By Teacher" />
        </Tabs>

        {!hasScope ? (
          <Alert severity="info" sx={{ mt: 1.5, borderRadius: 2 }}>
            Select an examination type or examination list above to load a scoped room summary.
          </Alert>
        ) : (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 1.25, mt: 1.5 }}>
              <FormControl size="small" fullWidth>
                <InputLabel>Academic Year</InputLabel>
                <Select label="Academic Year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} sx={{ bgcolor: '#fff' }}>
                  <MenuItem value="">Any year</MenuItem>
                  {academicYears.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <InputLabel>Term</InputLabel>
                <Select label="Term" value={term} onChange={(e) => setTerm(e.target.value)} sx={{ bgcolor: '#fff' }}>
                  <MenuItem value="">Any term</MenuItem>
                  {terms.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <InputLabel>Class</InputLabel>
                <Select label="Class" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} sx={{ bgcolor: '#fff' }}>
                  <MenuItem value="">Any class</MenuItem>
                  {(scopedData?.classes || []).map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" fullWidth>
                <InputLabel>Room</InputLabel>
                <Select label="Room" value={roomId} onChange={(e) => setRoomId(e.target.value)} sx={{ bgcolor: '#fff' }}>
                  <MenuItem value="">Any room</MenuItem>
                  {(scopedData?.rooms || []).map((r) => <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>)}
                </Select>
              </FormControl>
              <TextField size="small" type="date" label="From" value={fromDate} onChange={(e) => setFromDate(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ bgcolor: '#fff' }} />
              <TextField size="small" type="date" label="To" value={toDate} onChange={(e) => setToDate(e.target.value)} InputLabelProps={{ shrink: true }} sx={{ bgcolor: '#fff' }} />
              <FormControl size="small" fullWidth>
                <InputLabel>Status</InputLabel>
                <Select label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as any)} sx={{ bgcolor: '#fff' }}>
                  <MenuItem value="">Any status</MenuItem>
                  <MenuItem value="ASSIGNED">Assigned</MenuItem>
                  <MenuItem value="UNASSIGNED">Unassigned</MenuItem>
                  <MenuItem value="CONFLICT">Conflicts only</MenuItem>
                </Select>
              </FormControl>
            </Box>
            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
              <Button size="small" variant="contained" onClick={() => void load()} disabled={loading} sx={{ textTransform: 'none', bgcolor: NAVY, borderRadius: 1.5, fontWeight: 700 }}>Apply Filters</Button>
              <Button
                size="small"
                variant="text"
                onClick={() => {
                  setAcademicYear('');
                  setTerm('');
                  setClassFilter('');
                  setRoomId('');
                  setFromDate('');
                  setToDate('');
                  setStatusFilter('');
                  void load({ academicYear: '', term: '', classId: '', roomId: '', fromDate: '', toDate: '' });
                }}
                sx={{ textTransform: 'none', color: '#475569' }}
              >
                Reset filters
              </Button>
            </Stack>
          </>
        )}
      </Paper>

      {loading ? <Box sx={{ py: 5, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : null}
      {error ? <Alert severity="error">{error}</Alert> : null}

      {stats ? (
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} flexWrap="wrap" useFlexGap>
          <StatCard label="Exam Days" value={stats.examDays} icon={<EventNoteOutlinedIcon />} tone="#2563eb" />
          <StatCard label="Rooms" value={stats.rooms} icon={<MeetingRoomOutlinedIcon />} tone="#0891b2" />
          <StatCard label="Assigned" value={stats.assignedRows} icon={<CheckCircleOutlinedIcon />} tone="#059669" />
          <StatCard label="Unassigned" value={stats.unassignedRows} icon={<WarningAmberOutlinedIcon />} tone="#d97706" />
          <StatCard label="Conflicts" value={stats.conflictingTeachers} icon={<WarningAmberOutlinedIcon />} tone="#dc2626" />
        </Stack>
      ) : null}

      {hasScope && scopedData && viewMode === 'room' && !loading && !rows.length ? <Alert severity="info">No room-session rows match the selected filters.</Alert> : null}
      {hasScope && scopedData && viewMode === 'teacher' && !loading && !teacherMatrix.length ? <Alert severity="info">No teacher assignments match the selected filters.</Alert> : null}

      {viewMode === 'room' && rows.length ? (
        <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
          <TableContainer sx={{ maxHeight: 620 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {['Date', 'Session', 'Room', 'Class(es)', 'Invigilator(s)', 'Status'].map((h) => (
                    <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', bgcolor: '#f8fafc', color: '#475569', whiteSpace: 'nowrap' }}>{h}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id} hover sx={{ '&:nth-of-type(even)': { bgcolor: '#fcfdff' } }}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.78rem', color: NAVY }}>{fmtDate(r.date)}</Typography>
                      <Typography sx={{ fontSize: '0.68rem', color: '#94a3b8' }}>{r.date}</Typography>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.76rem', fontWeight: 600 }}>{r.sessionName}</Typography>
                      {r.startTime ? <Typography sx={{ fontSize: '0.68rem', color: '#64748b' }}>{r.startTime} - {r.endTime}</Typography> : null}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Typography sx={{ fontSize: '0.78rem', fontWeight: 600 }}>{r.roomName}</Typography>
                      {r.roomNumber ? <Typography sx={{ fontSize: '0.68rem', color: '#94a3b8' }}>Room {r.roomNumber}</Typography> : null}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {(r.classNames || []).map((c) => <Chip key={c} size="small" variant="outlined" label={c} sx={{ fontSize: '0.66rem' }} />)}
                        {!r.classNames?.length ? <Typography sx={{ fontSize: '0.72rem', color: '#94a3b8' }}>—</Typography> : null}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      {r.invigilators.length ? (
                        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                          {r.invigilators.map((i) => (
                            <Chip
                              key={i.id}
                              size="small"
                              label={i.teacherName}
                              color={r.hasConflict ? 'warning' : 'success'}
                              variant={r.hasConflict ? 'filled' : 'outlined'}
                              sx={{ fontSize: '0.66rem' }}
                            />
                          ))}
                        </Stack>
                      ) : <Typography sx={{ fontSize: '0.74rem', color: '#dc2626', fontWeight: 700 }}>Unassigned</Typography>}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <Stack direction="row" spacing={0.5}>
                        <Chip
                          size="small"
                          label={r.status === 'ASSIGNED' ? 'Assigned' : 'Unassigned'}
                          color={r.status === 'ASSIGNED' ? 'success' : 'error'}
                          variant={r.status === 'ASSIGNED' ? 'outlined' : 'filled'}
                          sx={{ fontSize: '0.64rem', fontWeight: 700 }}
                        />
                        {r.hasConflict ? <Chip size="small" label="Conflict" color="warning" sx={{ fontSize: '0.64rem', fontWeight: 700 }} /> : null}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ) : null}

      {viewMode === 'teacher' && teacherMatrix.length ? (
        <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden' }}>
          <Box sx={{ p: 1.5, px: 2, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
            <Typography sx={{ fontWeight: 800, color: NAVY }}>Teacher Assignments by Date & Session</Typography>
            <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>Each invigilator with every room assigned to them from the first to the last exam date.</Typography>
          </Box>
          <TableContainer sx={{ maxHeight: 620 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.7rem', textTransform: 'uppercase', bgcolor: '#f8fafc', color: '#475569', whiteSpace: 'nowrap', position: 'sticky', left: 0, zIndex: 4 }}>Teacher</TableCell>
                  {teacherColumns.map((c: any) => (
                    <TableCell key={c.key} sx={{ fontWeight: 800, fontSize: '0.62rem', textTransform: 'uppercase', bgcolor: '#f8fafc', color: '#475569', textAlign: 'center', whiteSpace: 'nowrap' }}>
                      {c.date}
                      <br />
                      <span style={{ color: '#94a3b8' }}>{c.sessionName}</span>
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {teacherMatrix.map((t) => (
                  <TableRow key={t.teacherUserId} hover>
                    <TableCell sx={{ position: 'sticky', left: 0, bgcolor: '#fff', zIndex: 1, whiteSpace: 'nowrap', fontWeight: 700, color: NAVY, fontSize: '0.78rem' }}>{t.teacherName}</TableCell>
                    {teacherColumns.map((c: any) => {
                      const rooms = t.cells.get(c.key) || [];
                      const multi = rooms.length > 1;
                      return (
                        <TableCell key={c.key} sx={{ textAlign: 'center', fontSize: '0.68rem', bgcolor: multi ? '#fff7ed' : undefined, color: multi ? '#b45309' : '#334155', whiteSpace: 'nowrap' }}>
                          {rooms.length ? rooms.join(', ') : '—'}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ) : null}

      {scopedData?.conflicts?.length ? (
        <Paper elevation={0} sx={{ p: 2, border: '1px solid #fed7aa', borderRadius: 3, bgcolor: '#fff7ed' }}>
          <Typography sx={{ fontWeight: 800, color: '#9a3412', mb: 1 }}>Overlapping Invigilators</Typography>
          <Stack spacing={0.75}>
            {scopedData.conflicts.map((c, i) => (
              <Typography key={i} sx={{ fontSize: '0.8rem', color: '#7c2d12' }}>
                <b>{c.teacherName}</b> — {fmtDate(c.date)} ({c.sessionCode}) in rooms {c.rooms.join(' and ')}
              </Typography>
            ))}
          </Stack>
        </Paper>
      ) : null}
    </Stack>
  );
}
