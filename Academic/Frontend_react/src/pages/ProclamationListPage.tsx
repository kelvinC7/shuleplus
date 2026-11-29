import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, FormControl, InputLabel, LinearProgress, MenuItem,
  Paper, Select, Switch, FormControlLabel, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useOrgAcademicPeriod } from '@/contexts/academic-settings-context';
import { getReportAnalysis, listReportCardPublications, smListClasses } from '@/services/api';
import type { ReportAnalysisData, ReportAnalysisStudent } from '@/types/report-analysis';

const BORDER = '#e2e8f0';
const PRIMARY = '#0f766e';

function competitionRank(rows: ReportAnalysisStudent[]) {
  let last: number | null = null;
  let rank = 0;
  return rows.map((r, i) => {
    const avg = r.average;
    if (avg == null) return { ...r, rank: null as number | null };
    if (last == null || avg !== last) { rank = i + 1; last = avg; }
    return { ...r, rank };
  });
}

function gradeFor(avg: number | null) {
  if (avg == null) return '-';
  if (avg >= 90) return 'A+';
  if (avg >= 80) return 'A';
  if (avg >= 70) return 'B';
  if (avg >= 60) return 'C';
  if (avg >= 50) return 'D';
  return 'E';
}
function remarkFor(avg: number | null) {
  if (avg == null) return 'Incomplete';
  if (avg >= 90) return 'Outstanding';
  if (avg >= 80) return 'Very Good';
  if (avg >= 70) return 'Good';
  if (avg >= 60) return 'Satisfactory';
  if (avg >= 50) return 'Average';
  return 'Needs Improvement';
}

export default function ProclamationListPage() {
  const period = useOrgAcademicPeriod();
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [classId, setClassId] = useState('');
  const [academicYear, setAcademicYear] = useState(period.academicYear || '2026');
  const [term, setTerm] = useState(period.currentTerm || 'TERM_I');
  const [reportKind, setReportKind] = useState<'standard' | 'midterm' | 'beginning'>('standard');
  const [gender, setGender] = useState('all');
  const [status, setStatus] = useState<'all' | 'in_progress' | 'submitted' | 'approved'>('all');
  const [includeIncomplete, setIncludeIncomplete] = useState(true);
  const [q, setQ] = useState('');
  const [data, setData] = useState<ReportAnalysisData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (period.academicYear) setAcademicYear(period.academicYear); if (period.currentTerm) setTerm(period.currentTerm); }, [period.academicYear, period.currentTerm]);

  useEffect(() => {
    smListClasses().then((rows: any[]) => {
      const mapped = (Array.isArray(rows) ? rows : []).map((r: any) => ({ id: String(r.id), name: r.name || r.className || 'Class' }));
      setClasses(mapped);
      if (!classId && mapped[0]) setClassId(mapped[0].id);
    }).catch(() => {});
  }, []); // eslint-disable-line

  const load = useCallback(async () => {
    if (!classId) return;
    setLoading(true); setError(null);
    try {
      const d = await getReportAnalysis({ classId, academicYear, term, reportKind, status });
      setData(d);
    } catch (e: any) { setError(e?.message || 'Failed to load proclamation'); }
    finally { setLoading(false); }
  }, [classId, academicYear, term, reportKind, status]);

  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    let list = [...(data?.students ?? [])];
    if (!includeIncomplete) list = list.filter((s) => s.average != null && s.missingCourses === 0);
    if (gender !== 'all') list = list.filter((s) => String(s.gender ?? '').toLowerCase().startsWith(gender));
    if (q.trim()) {
      const qq = q.toLowerCase();
      list = list.filter((s) => s.name.toLowerCase().includes(qq) || String(s.admissionNo ?? '').toLowerCase().includes(qq));
    }
    list.sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name));
    return competitionRank(list);
  }, [data, includeIncomplete, gender, q]);

  const exportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    doc.setFontSize(14); doc.text('STUDENT PROCLAMATION', 14, 14);
    doc.setFontSize(9); doc.text(`${data.period.classLabel} · ${academicYear} · ${term} · ${reportKind.toUpperCase()}`, 14, 20);
    autoTable(doc, {
      startY: 24,
      head: [['Rank', 'Admission No', 'Student Name', 'Gender', 'Subjects', 'Total', 'Average', 'Grade', 'Remark']],
      body: rows.map((r) => [r.rank ?? '-', r.admissionNo ?? '-', r.name, r.gender ?? '-', r.coursesAssessed, r.totalMarks ?? '-', r.average != null ? r.average.toFixed(2) : '-', gradeFor(r.average), remarkFor(r.average)]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [15, 118, 110] },
    });
    doc.save(`proclamation-${data.period.classLabel}-${term}.pdf`);
  };

  const exportCsv = () => {
    const header = ['Rank', 'Admission No', 'Student Name', 'Gender', 'Subjects', 'Total', 'Average', 'Grade', 'Remark'];
    const body = rows.map((r) => [r.rank ?? '', r.admissionNo ?? '', r.name, r.gender ?? '', r.coursesAssessed, r.totalMarks ?? '', r.average != null ? r.average.toFixed(2) : '', gradeFor(r.average), remarkFor(r.average)]);
    const csv = [header, ...body].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `proclamation-${term}.csv`; a.click();
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: 'auto' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a' }}>Overall Proclamation</Typography>
          <Typography sx={{ color: '#64748b', fontSize: '0.875rem' }}>Rank students by overall average for the selected class and reporting period.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none' }}>Print</Button>
          <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={exportCsv} sx={{ textTransform: 'none' }}>Excel/CSV</Button>
          <Button variant="contained" startIcon={<FileDownloadOutlinedIcon />} onClick={exportPdf} sx={{ textTransform: 'none', bgcolor: PRIMARY }}>PDF</Button>
        </Box>
      </Box>

      <Paper sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(6,1fr)' }, gap: 1.5 }}>
          <FormControl size="small"><InputLabel>Class</InputLabel><Select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>{classes.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</Select></FormControl>
          <TextField size="small" label="Academic Year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
          <TextField size="small" label="Term" value={term} onChange={(e) => setTerm(e.target.value)} />
          <FormControl size="small"><InputLabel>Report Type</InputLabel><Select label="Report Type" value={reportKind} onChange={(e) => setReportKind(e.target.value as any)}><MenuItem value="beginning">Beginning</MenuItem><MenuItem value="midterm">Mid-Term</MenuItem><MenuItem value="standard">Term/Standard</MenuItem></Select></FormControl>
          <FormControl size="small"><InputLabel>Gender</InputLabel><Select label="Gender" value={gender} onChange={(e) => setGender(e.target.value)}><MenuItem value="all">All</MenuItem><MenuItem value="m">Boys</MenuItem><MenuItem value="f">Girls</MenuItem></Select></FormControl>
          <FormControl size="small"><InputLabel>Status</InputLabel><Select label="Status" value={status} onChange={(e) => setStatus(e.target.value as any)}><MenuItem value="all">All</MenuItem><MenuItem value="in_progress">In progress</MenuItem><MenuItem value="submitted">Submitted</MenuItem><MenuItem value="approved">Approved</MenuItem></Select></FormControl>
        </Box>
        <Box sx={{ display: 'flex', gap: 2, mt: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <TextField size="small" label="Search student / admission no" value={q} onChange={(e) => setQ(e.target.value)} sx={{ minWidth: 260 }} />
          <FormControlLabel control={<Switch checked={includeIncomplete} onChange={(e) => setIncludeIncomplete(e.target.checked)} />} label="Include incomplete students" />
          {data && <Chip icon={<EmojiEventsOutlinedIcon />} label={`${rows.length} students`} color="success" variant="outlined" />}
        </Box>
      </Paper>

      {loading && <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {rows[0] && (
        <Paper sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3, bgcolor: '#f0fdfa' }}>
          <Typography sx={{ fontSize: '0.75rem', fontWeight: 700, color: PRIMARY, textTransform: 'uppercase', letterSpacing: '0.08em' }}>1st Position</Typography>
          <Typography sx={{ fontSize: '1.25rem', fontWeight: 800 }}>{rows[0].name}</Typography>
          <Typography sx={{ color: '#334155' }}>Average: {rows[0].average?.toFixed(2)}% · {remarkFor(rows[0].average)}</Typography>
        </Paper>
      )}

      <TableContainer component={Paper} sx={{ border: `1px solid ${BORDER}`, borderRadius: 3 }}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ bgcolor: '#f8fafc' }}>
              {['Rank', 'Admission No', 'Student Name', 'Gender', 'Subjects', 'Total', 'Average', 'Grade', 'Remark'].map((h) => (
                <TableCell key={h} sx={{ fontWeight: 700, fontSize: '0.75rem' }}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.studentId} hover>
                <TableCell sx={{ fontWeight: 700 }}>{r.rank ?? '-'}</TableCell>
                <TableCell>{r.admissionNo ?? '-'}</TableCell>
                <TableCell sx={{ fontWeight: 600 }}>{r.name}</TableCell>
                <TableCell>{r.gender ?? '-'}</TableCell>
                <TableCell>{r.coursesAssessed}</TableCell>
                <TableCell>{r.totalMarks != null ? r.totalMarks.toFixed(2) : '-'}</TableCell>
                <TableCell sx={{ fontWeight: 700, color: PRIMARY }}>{r.average != null ? r.average.toFixed(2) : '-'}</TableCell>
                <TableCell><Chip size="small" label={gradeFor(r.average)} sx={{ fontWeight: 700 }} /></TableCell>
                <TableCell>{remarkFor(r.average)}</TableCell>
              </TableRow>
            ))}
            {!loading && rows.length === 0 && (
              <TableRow><TableCell colSpan={9} sx={{ py: 4, textAlign: 'center', color: '#64748b' }}>No students found for the selected filters.</TableCell></TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
