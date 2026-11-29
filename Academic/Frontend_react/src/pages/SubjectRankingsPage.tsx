import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, FormControl, InputLabel, LinearProgress, MenuItem, Paper,
  Select, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useOrgAcademicPeriod } from '@/contexts/academic-settings-context';
import { getReportAnalysis, smListClasses } from '@/services/api';
import type { ReportAnalysisData } from '@/types/report-analysis';

const BORDER = '#e2e8f0';
const PRIMARY = '#0f766e';

type Row = { rank: number | null; studentId: string; name: string; admissionNo: string | null; gender?: string | null; average: number };

function rankRows(rows: Omit<Row, 'rank'>[]) {
  const sorted = [...rows].sort((a, b) => b.average - a.average || a.name.localeCompare(b.name));
  let last: number | null = null; let rank = 0;
  return sorted.map((r, i) => {
    if (last == null || r.average !== last) { rank = i + 1; last = r.average; }
    return { ...r, rank };
  });
}

export default function SubjectRankingsPage() {
  const period = useOrgAcademicPeriod();
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [classId, setClassId] = useState('');
  const [academicYear, setAcademicYear] = useState(period.academicYear || '2026');
  const [term, setTerm] = useState(period.currentTerm || 'TERM_I');
  const [reportKind, setReportKind] = useState<'standard' | 'midterm' | 'beginning'>('standard');
  const [subjectId, setSubjectId] = useState('all');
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
    catch (e: any) { setError(e?.message || 'Failed to load subject rankings'); }
    finally { setLoading(false); }
  }, [classId, academicYear, term, reportKind]);
  useEffect(() => { void load(); }, [load]);

  const courseRankings = useMemo(() => {
    if (!data) return [];
    const courses = subjectId === 'all' ? data.courses : data.courses.filter((c) => c.subjectId === subjectId);
    return courses.map((course) => {
      const rows = data.students.flatMap((s) => {
        const cell = s.subjects.find((x) => x.subjectId === course.subjectId);
        if (!cell || cell.status !== 'entered' || cell.percentage == null) return [];
        return [{ studentId: s.studentId, name: s.name, admissionNo: s.admissionNo, gender: s.gender, average: cell.percentage }];
      });
      return { course, rows: rankRows(rows) };
    });
  }, [data, subjectId]);

  const exportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    courseRankings.forEach((g, idx) => {
      if (idx > 0) doc.addPage();
      doc.setFontSize(13); doc.text(`${g.course.subject} - Student Ranking`, 14, 14);
      doc.setFontSize(9); doc.text(`${data.period.classLabel} · ${term} · ${academicYear}`, 14, 20);
      autoTable(doc, {
        startY: 24,
        head: [['Rank', 'Admission No', 'Student', 'Gender', 'Score', 'Status']],
        body: g.rows.map((r) => [r.rank ?? '-', r.admissionNo ?? '-', r.name, r.gender ?? '-', r.average.toFixed(2), r.average < 50 ? 'Below 50' : r.rank != null && r.rank <= 3 ? 'Top 3' : 'Pass']),
        styles: { fontSize: 8 }, headStyles: { fillColor: [15, 118, 110] },
        didParseCell: (hook) => { if (hook.section === 'body' && hook.column.index === 4 && Number(hook.cell.raw) < 50) { hook.cell.styles.textColor = [220, 38, 38]; hook.cell.styles.fontStyle = 'bold'; } },
      });
    });
    doc.save(`subject-rankings-${data.period.classLabel}-${term}.pdf`);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1400, mx: 'auto' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a' }}>Subject Rankings</Typography>
          <Typography sx={{ color: '#64748b', fontSize: '0.875rem' }}>Rank students per individual subject/course.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none' }}>Print</Button>
          <Button variant="contained" startIcon={<FileDownloadOutlinedIcon />} onClick={exportPdf} sx={{ textTransform: 'none', bgcolor: PRIMARY }}>PDF</Button>
        </Box>
      </Box>

      <Paper sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, gap: 1.5 }}>
          <FormControl size="small"><InputLabel>Class</InputLabel><Select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>{classes.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</Select></FormControl>
          <TextField size="small" label="Academic Year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
          <TextField size="small" label="Term" value={term} onChange={(e) => setTerm(e.target.value)} />
          <FormControl size="small"><InputLabel>Report Type</InputLabel><Select label="Report Type" value={reportKind} onChange={(e) => setReportKind(e.target.value as any)}><MenuItem value="beginning">Beginning</MenuItem><MenuItem value="midterm">Mid-Term</MenuItem><MenuItem value="standard">Term/Standard</MenuItem></Select></FormControl>
          <FormControl size="small"><InputLabel>Course</InputLabel><Select label="Course" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><MenuItem value="all">All courses</MenuItem>{(data?.courses ?? []).map((c) => <MenuItem key={c.subjectId} value={c.subjectId}>{c.subject}</MenuItem>)}</Select></FormControl>
        </Box>
      </Paper>

      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {courseRankings.map((g) => (
        <Paper key={g.course.subjectId} sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', mb: 1 }}>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '1rem' }}>{g.course.subject} - Student Ranking</Typography>
              <Typography sx={{ color: '#64748b', fontSize: '0.8rem' }}>{data?.period.classLabel} · {term}</Typography>
            </Box>
            {g.rows[0] && <Chip label={`Top: ${g.rows[0].name} (${g.rows[0].average.toFixed(1)}%)`} color="success" variant="outlined" />}
          </Box>
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow sx={{ bgcolor: '#f8fafc' }}>{['Rank', 'Admission No', 'Student', 'Gender', 'Score', 'Status'].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}</TableRow></TableHead>
              <TableBody>
                {g.rows.map((r) => (
                  <TableRow key={r.studentId} hover sx={r.rank != null && r.rank <= 3 ? { bgcolor: '#f0fdf4' } : undefined}>
                    <TableCell sx={{ fontWeight: 700 }}>{r.rank ?? '-'}</TableCell>
                    <TableCell>{r.admissionNo ?? '-'}</TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>{r.name}</TableCell>
                    <TableCell>{r.gender ?? '-'}</TableCell>
                    <TableCell sx={{ fontWeight: 700, color: r.average < 50 ? '#dc2626' : PRIMARY }}>{r.average.toFixed(2)}%</TableCell>
                    <TableCell>{r.average < 50 ? <Chip size="small" color="error" label="Below 50" /> : r.rank != null && r.rank <= 3 ? <Chip size="small" color="success" label="Top 3" /> : <Chip size="small" label="Pass" variant="outlined" />}</TableCell>
                  </TableRow>
                ))}
                {g.rows.length === 0 && <TableRow><TableCell colSpan={6} sx={{ py: 3, textAlign: 'center', color: '#64748b' }}>No marks entered for this subject.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      ))}
    </Box>
  );
}
