import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, Drawer, FormControl, IconButton, InputLabel, LinearProgress, MenuItem,
  Paper, Select, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useOrgAcademicPeriod } from '@/contexts/academic-settings-context';
import { getReportAnalysis, smListClasses } from '@/services/api';
import type { ReportAnalysisData, ReportAnalysisStudent } from '@/types/report-analysis';

const BORDER = '#e2e8f0';
const PRIMARY = '#0f766e';

function competitionRank(rows: ReportAnalysisStudent[]) {
  let last: number | null = null; let rank = 0;
  return rows.map((r, i) => {
    const avg = r.average;
    if (avg == null) return { ...r, rank: null as number | null };
    if (last == null || avg !== last) { rank = i + 1; last = avg; }
    return { ...r, rank };
  });
}

export default function DetailedMarksAnalysisPage() {
  const period = useOrgAcademicPeriod();
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [classId, setClassId] = useState('');
  const [academicYear, setAcademicYear] = useState(period.academicYear || '2026');
  const [term, setTerm] = useState(period.currentTerm || 'TERM_I');
  const [reportKind, setReportKind] = useState<'standard' | 'midterm' | 'beginning'>('standard');
  const [passMark, setPassMark] = useState(50);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<(ReportAnalysisStudent & { rank: number | null }) | null>(null);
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
    try { setData(await getReportAnalysis({ classId, academicYear, term, reportKind, status: 'all' })); }
    catch (e: any) { setError(e?.message || 'Failed to load detailed marks analysis'); }
    finally { setLoading(false); }
  }, [classId, academicYear, term, reportKind]);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    let list = [...(data?.students ?? [])];
    if (q.trim()) {
      const qq = q.toLowerCase();
      list = list.filter((s) => s.name.toLowerCase().includes(qq) || String(s.admissionNo ?? '').toLowerCase().includes(qq));
    }
    list.sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name));
    let ranked = competitionRank(list);
    if (statusFilter === 'good') ranked = ranked.filter((r) => (r.average ?? 0) >= passMark);
    if (statusFilter === 'needs') ranked = ranked.filter((r) => r.average != null && r.average < passMark);
    if (statusFilter === 'incomplete') ranked = ranked.filter((r) => r.missingCourses > 0 || r.average == null);
    return ranked;
  }, [data, q, statusFilter, passMark]);

  const failedSubjects = (s: ReportAnalysisStudent) => s.subjects.filter((x) => x.status === 'entered' && (x.percentage ?? 0) < passMark);
  const exportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(13); doc.text('DETAILED STUDENT MARKS ANALYSIS', 14, 14);
    doc.setFontSize(9); doc.text(`${data.period.classLabel} · ${term} · ${academicYear} · Pass mark: ${passMark}%`, 14, 20);
    const head = [['Rank', 'Admission No', 'Student', ...data.courses.map((c) => c.subject), 'Below Pass', 'Failed Subjects', 'Average', 'Status']];
    const body = rows.map((r) => {
      const failed = failedSubjects(r);
      return [r.rank ?? '-', r.admissionNo ?? '-', r.name, ...data.courses.map((c) => { const cell = r.subjects.find((s) => s.subjectId === c.subjectId); return cell?.status === 'entered' ? String(cell.percentage ?? '-') : cell?.status === 'absent' ? 'ABS' : '-'; }), String(failed.length), failed.map((f) => `${f.subject} (${f.percentage})`).join(', ') || '-', r.average != null ? r.average.toFixed(2) : '-', r.average == null ? 'Incomplete' : r.average < passMark ? 'Needs Improvement' : 'Good'];
    });
    autoTable(doc, { startY: 24, head, body, styles: { fontSize: 6, cellPadding: 1.5 }, headStyles: { fillColor: [15, 118, 110] } });
    doc.save(`detailed-marks-${data.period.classLabel}-${term}.pdf`);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1800, mx: 'auto' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a' }}>Detailed Marks Analysis</Typography>
          <Typography sx={{ color: '#64748b', fontSize: '0.875rem' }}>All students, all subjects, failed subjects, and weakness analysis.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none' }}>Print</Button>
          <Button variant="contained" startIcon={<FileDownloadOutlinedIcon />} onClick={exportPdf} sx={{ textTransform: 'none', bgcolor: PRIMARY }}>PDF</Button>
        </Box>
      </Box>

      <Paper sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(7,1fr)' }, gap: 1.5 }}>
          <FormControl size="small"><InputLabel>Class</InputLabel><Select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>{classes.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</Select></FormControl>
          <TextField size="small" label="Academic Year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
          <TextField size="small" label="Term" value={term} onChange={(e) => setTerm(e.target.value)} />
          <FormControl size="small"><InputLabel>Report Type</InputLabel><Select label="Report Type" value={reportKind} onChange={(e) => setReportKind(e.target.value as any)}><MenuItem value="beginning">Beginning</MenuItem><MenuItem value="midterm">Mid-Term</MenuItem><MenuItem value="standard">Term/Standard</MenuItem></Select></FormControl>
          <TextField size="small" label="Pass mark %" type="number" value={passMark} onChange={(e) => setPassMark(Number(e.target.value) || 50)} />
          <FormControl size="small"><InputLabel>Student status</InputLabel><Select label="Student status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><MenuItem value="all">All students</MenuItem><MenuItem value="good">Good performers</MenuItem><MenuItem value="needs">Needs improvement</MenuItem><MenuItem value="incomplete">Incomplete assessments</MenuItem></Select></FormControl>
          <TextField size="small" label="Search student" value={q} onChange={(e) => setQ(e.target.value)} />
        </Box>
      </Paper>

      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper} sx={{ border: `1px solid ${BORDER}`, borderRadius: 3, overflowX: 'auto' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {['Rank', 'Admission No', 'Student', 'Gender', ...(data?.courses ?? []).map((c) => c.subject), 'Below Pass', 'Failed Subjects', 'Average', 'Status'].map((h) => (
                <TableCell key={h} sx={{ fontWeight: 700, fontSize: '0.72rem', whiteSpace: 'nowrap', bgcolor: '#f8fafc' }}>{h}</TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => {
              const failed = failedSubjects(r);
              return (
                <TableRow key={r.studentId} hover sx={{ cursor: 'pointer' }} onClick={() => setSelected(r)}>
                  <TableCell sx={{ fontWeight: 700 }}>{r.rank ?? '-'}</TableCell>
                  <TableCell>{r.admissionNo ?? '-'}</TableCell>
                  <TableCell sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{r.name}</TableCell>
                  <TableCell>{r.gender ?? '-'}</TableCell>
                  {(data?.courses ?? []).map((c) => {
                    const cell = r.subjects.find((s) => s.subjectId === c.subjectId);
                    const val = cell?.status === 'entered' ? cell.percentage : null;
                    const below = val != null && val < passMark;
                    return <TableCell key={c.subjectId} sx={{ fontWeight: below ? 800 : 500, color: below ? '#dc2626' : val == null ? '#94a3b8' : '#0f172a', bgcolor: below ? '#fef2f2' : undefined }}>{val != null ? val.toFixed(0) : cell?.status === 'absent' ? 'ABS' : '-'}</TableCell>;
                  })}
                  <TableCell sx={{ fontWeight: 700, color: failed.length ? '#dc2626' : '#16a34a' }}>{failed.length}</TableCell>
                  <TableCell sx={{ maxWidth: 240, fontSize: '0.72rem', color: failed.length ? '#991b1b' : '#64748b' }}>{failed.length ? failed.map((f) => `${f.subject} (${f.percentage})`).join(', ') : '-'}</TableCell>
                  <TableCell sx={{ fontWeight: 800, color: PRIMARY }}>{r.average != null ? r.average.toFixed(2) : '-'}</TableCell>
                  <TableCell>{r.average == null ? <Chip size="small" label="Incomplete" /> : r.average < passMark ? <Chip size="small" color="error" label="Needs Improvement" /> : <Chip size="small" color="success" label="Good" />}</TableCell>
                </TableRow>
              );
            })}
            {!loading && rows.length === 0 && <TableRow><TableCell colSpan={8 + (data?.courses.length ?? 0)} sx={{ py: 4, textAlign: 'center', color: '#64748b' }}>No students found.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </TableContainer>

      <Drawer anchor="right" open={!!selected} onClose={() => setSelected(null)} PaperProps={{ sx: { width: { xs: '100%', sm: 480 }, p: 2.5 } }}>
        {selected && (
          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '1.15rem' }}>{selected.name}</Typography>
                <Typography sx={{ color: '#64748b', fontSize: '0.82rem' }}>{selected.admissionNo ?? 'No admission no'} · {selected.gender ?? '-'} · {data?.period.classLabel}</Typography>
              </Box>
              <IconButton onClick={() => setSelected(null)}><CloseIcon /></IconButton>
            </Box>
            <Paper variant="outlined" sx={{ p: 1.5, mb: 2, borderRadius: 2, bgcolor: '#f8fafc' }}>
              <Typography sx={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}>OVERALL AVERAGE</Typography>
              <Typography sx={{ fontSize: '1.75rem', fontWeight: 800, color: PRIMARY }}>{selected.average != null ? `${selected.average.toFixed(2)}%` : '-'}</Typography>
              <Typography sx={{ fontSize: '0.8rem', color: '#475569' }}>Rank: {selected.rank ?? '-'} · Courses below {passMark}%: {failedSubjects(selected).length}</Typography>
            </Paper>
            <Typography sx={{ fontWeight: 700, mb: 1 }}>Subject results</Typography>
            {selected.subjects.map((s) => {
              const below = s.status === 'entered' && (s.percentage ?? 0) < passMark;
              return (
                <Box key={s.subjectId} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.75, borderBottom: `1px solid ${BORDER}` }}>
                  <Typography sx={{ fontSize: '0.84rem' }}>{s.subject}</Typography>
                  <Typography sx={{ fontSize: '0.84rem', fontWeight: 700, color: below ? '#dc2626' : '#0f172a' }}>{s.status === 'entered' ? `${s.percentage}%` : s.status.toUpperCase()}</Typography>
                </Box>
              );
            })}
            {failedSubjects(selected).length > 0 && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '0.82rem' }}>Failed / below {passMark}%</Typography>
                <Typography sx={{ fontSize: '0.8rem' }}>{failedSubjects(selected).map((f) => `${f.subject} (${f.percentage})`).join(', ')}</Typography>
              </Alert>
            )}
          </Box>
        )}
      </Drawer>
    </Box>
  );
}
