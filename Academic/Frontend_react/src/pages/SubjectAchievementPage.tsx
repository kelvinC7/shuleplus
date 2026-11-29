import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, FormControl, InputLabel, LinearProgress, MenuItem, Paper,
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
const RANGES = [
  { label: '100-90', min: 90, max: 100, cls: 'Outstanding' },
  { label: '89-80', min: 80, max: 89.999, cls: 'Very Good' },
  { label: '79-70', min: 70, max: 79.999, cls: 'Good' },
  { label: '69-60', min: 60, max: 69.999, cls: 'Satisfactory' },
  { label: '59-50', min: 50, max: 59.999, cls: 'Average' },
  { label: '49-40', min: 40, max: 49.999, cls: 'Weak' },
  { label: '39-0', min: 0, max: 39.999, cls: 'Very Weak' },
];

function normGender(g?: string | null) {
  const v = String(g ?? '').toLowerCase();
  if (v.startsWith('m')) return 'M';
  if (v.startsWith('f')) return 'F';
  return 'O';
}

export default function SubjectAchievementPage() {
  const period = useOrgAcademicPeriod();
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [classId, setClassId] = useState('');
  const [academicYear, setAcademicYear] = useState(period.academicYear || '2026');
  const [term, setTerm] = useState(period.currentTerm || 'TERM_I');
  const [reportKind, setReportKind] = useState<'standard' | 'midterm' | 'beginning'>('standard');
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
    catch (e: any) { setError(e?.message || 'Failed to load subject achievement'); }
    finally { setLoading(false); }
  }, [classId, academicYear, term, reportKind]);
  useEffect(() => { void load(); }, [load]);

  const subjectStats = useMemo(() => {
    if (!data) return [];
    return data.courses.map((course) => {
      const cells = data.students.map((s) => {
        const cell = s.subjects.find((x) => x.subjectId === course.subjectId);
        const pct = cell?.status === 'entered' ? cell.percentage : null;
        return { gender: normGender(s.gender), pct };
      }).filter((c) => c.pct != null) as Array<{ gender: 'M' | 'F' | 'O'; pct: number }>;

      const byRange = RANGES.map((r) => {
        const inRange = cells.filter((c) => c.pct >= r.min && c.pct <= r.max);
        const boys = inRange.filter((c) => c.gender === 'M').length;
        const girls = inRange.filter((c) => c.gender === 'F').length;
        return { ...r, boys, girls, total: boys + girls };
      });
      const boys = cells.filter((c) => c.gender === 'M');
      const girls = cells.filter((c) => c.gender === 'F');
      const avg = (arr: number[]) => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
      const boysAvg = avg(boys.map((c) => c.pct));
      const girlsAvg = avg(girls.map((c) => c.pct));
      const overall = avg(cells.map((c) => c.pct));
      const below50 = cells.filter((c) => c.pct < 50).length;
      return { course, byRange, boysCount: boys.length, girlsCount: girls.length, boysAvg, girlsAvg, overall, below50, assessed: cells.length };
    });
  }, [data]);

  const exportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    let y = 14;
    doc.setFontSize(14); doc.text('SUBJECT ACHIEVEMENT ANALYSIS - BOYS VS GIRLS', 14, y); y += 6;
    doc.setFontSize(9); doc.text(`${data.period.classLabel} · ${academicYear} · ${term} · ${reportKind.toUpperCase()}`, 14, y); y += 4;
    subjectStats.forEach((s, idx) => {
      if (idx > 0) { doc.addPage(); y = 14; }
      doc.setFontSize(11); doc.text(`${s.course.subject} - Achievement Analysis`, 14, y); y += 2;
      autoTable(doc, {
        startY: y + 2,
        head: [['Score Range', 'Classification', 'Boys', 'Girls', 'Total']],
        body: [
          ...s.byRange.map((r) => [r.label, r.cls, String(r.boys), String(r.girls), String(r.total)]),
          ['Total', '', String(s.boysCount), String(s.girlsCount), String(s.assessed)],
        ],
        styles: { fontSize: 8 }, headStyles: { fillColor: [15, 118, 110] },
      });
      const endY = (doc as any).lastAutoTable?.finalY ?? y + 30;
      doc.setFontSize(9);
      doc.text(`Boys Avg: ${s.boysAvg?.toFixed(1) ?? '-'}%   Girls Avg: ${s.girlsAvg?.toFixed(1) ?? '-'}%   Overall: ${s.overall?.toFixed(1) ?? '-'}%   Below 50: ${s.below50} (${s.assessed ? ((s.below50 / s.assessed) * 100).toFixed(1) : 0}%)`, 14, endY + 8);
    });
    doc.save(`subject-achievement-${data.period.classLabel}-${term}.pdf`);
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: 1500, mx: 'auto' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', mb: 2 }}>
        <Box>
          <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a' }}>Subject Achievement Analysis</Typography>
          <Typography sx={{ color: '#64748b', fontSize: '0.875rem' }}>Performance per subject by score range, separated by boys and girls.</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none' }}>Print</Button>
          <Button variant="contained" startIcon={<FileDownloadOutlinedIcon />} onClick={exportPdf} sx={{ textTransform: 'none', bgcolor: PRIMARY }}>PDF</Button>
        </Box>
      </Box>

      <Paper sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: 1.5 }}>
          <FormControl size="small"><InputLabel>Class</InputLabel><Select label="Class" value={classId} onChange={(e) => setClassId(e.target.value)}>{classes.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}</Select></FormControl>
          <TextField size="small" label="Academic Year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} />
          <TextField size="small" label="Term" value={term} onChange={(e) => setTerm(e.target.value)} />
          <FormControl size="small"><InputLabel>Report Type</InputLabel><Select label="Report Type" value={reportKind} onChange={(e) => setReportKind(e.target.value as any)}><MenuItem value="beginning">Beginning</MenuItem><MenuItem value="midterm">Mid-Term</MenuItem><MenuItem value="standard">Term/Standard</MenuItem></Select></FormControl>
        </Box>
      </Paper>

      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {subjectStats.map((s) => (
        <Paper key={s.course.subjectId} sx={{ p: 2, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
          <Typography sx={{ fontWeight: 800, fontSize: '1rem', mb: 0.5 }}>{s.course.subject} - Achievement Analysis</Typography>
          <Typography sx={{ color: '#64748b', fontSize: '0.8rem', mb: 1.5 }}>{data?.period.classLabel} · {term} · {s.assessed} students assessed</Typography>
          <TableContainer>
            <Table size="small">
              <TableHead><TableRow sx={{ bgcolor: '#f8fafc' }}>{['Score range', 'Classification', 'Boys', 'Girls', 'Total'].map((h) => <TableCell key={h} sx={{ fontWeight: 700 }}>{h}</TableCell>)}</TableRow></TableHead>
              <TableBody>
                {s.byRange.map((r) => (
                  <TableRow key={r.label} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{r.label}</TableCell>
                    <TableCell>{r.cls}</TableCell>
                    <TableCell>{r.boys}</TableCell>
                    <TableCell>{r.girls}</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>{r.total}</TableCell>
                  </TableRow>
                ))}
                <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                  <TableCell sx={{ fontWeight: 800 }}>Total</TableCell><TableCell />
                  <TableCell sx={{ fontWeight: 800 }}>{s.boysCount}</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>{s.girlsCount}</TableCell>
                  <TableCell sx={{ fontWeight: 800 }}>{s.assessed}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mt: 1.5 }}>
            {[['Boys Average', s.boysAvg], ['Girls Average', s.girlsAvg], ['Overall', s.overall]].map(([label, val]) => (
              <Paper key={String(label)} variant="outlined" sx={{ px: 2, py: 1, borderRadius: 2 }}>
                <Typography sx={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>{label as string}</Typography>
                <Typography sx={{ fontWeight: 800, color: PRIMARY }}>{val != null ? `${(val as number).toFixed(1)}%` : '-'}</Typography>
              </Paper>
            ))}
            <Paper variant="outlined" sx={{ px: 2, py: 1, borderRadius: 2 }}>
              <Typography sx={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 700 }}>Below 50</Typography>
              <Typography sx={{ fontWeight: 800, color: '#dc2626' }}>{s.below50} ({s.assessed ? ((s.below50 / s.assessed) * 100).toFixed(1) : 0}%)</Typography>
            </Paper>
          </Box>
        </Paper>
      ))}
      {!loading && subjectStats.length === 0 && <Alert severity="info">Select a class to view subject achievement analysis.</Alert>}
    </Box>
  );
}
