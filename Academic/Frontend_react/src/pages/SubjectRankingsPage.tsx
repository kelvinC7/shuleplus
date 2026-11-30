import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControl,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getReportAnalysis } from '@/services/api';
import type { ReportAnalysisData } from '@/types/report-analysis';
import {
  LoadingCards,
  PerformancePageHeader,
  PeriodFilterBar,
  StatCard,
  formatTermLabel,
  scoreColor,
  usePerformanceFilters,
} from '@/components/performance/performance-filters';

const BORDER = '#e2e8f0';
const PRIMARY = '#0f766e';

type Row = {
  rank: number | null;
  studentId: string;
  name: string;
  admissionNo: string | null;
  gender?: string | null;
  average: number;
};

function rankRows(rows: Omit<Row, 'rank'>[]): Row[] {
  const sorted = [...rows].sort((a, b) => b.average - a.average || a.name.localeCompare(b.name));
  let last: number | null = null;
  let rank = 0;
  return sorted.map((r, i) => {
    if (last == null || r.average !== last) {
      rank = i + 1;
      last = r.average;
    }
    return { ...r, rank };
  });
}

function rankStyle(rank: number | null) {
  if (rank === 1) return { bg: '#fef9c3', fg: '#854d0e', border: '#fde047' };
  if (rank === 2) return { bg: '#f1f5f9', fg: '#334155', border: '#cbd5e1' };
  if (rank === 3) return { bg: '#fff1e6', fg: '#9a3412', border: '#fdba74' };
  return { bg: '#fff', fg: '#334155', border: '#e2e8f0' };
}

export default function SubjectRankingsPage() {
  const filters = usePerformanceFilters('standard');
  const { classId, academicYear, term, reportKind } = filters;
  const [subjectId, setSubjectId] = useState('all');
  const [data, setData] = useState<ReportAnalysisData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!classId || !academicYear) return;
    setLoading(true);
    setError(null);
    try {
      setData(await getReportAnalysis({ classId, academicYear, term: term || undefined, reportKind, status: 'all' }));
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load subject rankings');
    } finally {
      setLoading(false);
    }
  }, [classId, academicYear, term, reportKind]);

  useEffect(() => {
    void load();
  }, [load]);

  const courseRankings = useMemo(() => {
    if (!data) return [];
    const courses = subjectId === 'all' ? data.courses : data.courses.filter((c) => c.subjectId === subjectId);
    return courses.map((course) => {
      const rows = data.students.flatMap((s) => {
        const cell = s.subjects.find((x) => x.subjectId === course.subjectId);
        if (!cell || cell.status !== 'entered' || cell.percentage == null) return [];
        return [{ studentId: s.studentId, name: s.name, admissionNo: s.admissionNo, gender: s.gender, average: cell.percentage }];
      });
      const ranked = rankRows(rows);
      const average = ranked.length ? ranked.reduce((sum, r) => sum + r.average, 0) / ranked.length : null;
      const below = ranked.filter((r) => r.average < 50).length;
      return { course, rows: ranked, average, below, top: ranked[0] ?? null };
    });
  }, [data, subjectId]);

  const summary = useMemo(() => {
    if (!courseRankings.length) return null;
    const totals = courseRankings.flatMap((c) => c.rows.map((r) => r.average));
    const avg = totals.length ? totals.reduce((a, b) => a + b, 0) / totals.length : null;
    return {
      courses: courseRankings.length,
      students: new Set(courseRankings.flatMap((c) => c.rows.map((r) => r.studentId))).size,
      average: avg,
      below: courseRankings.reduce((s, c) => s + c.below, 0),
    };
  }, [courseRankings]);

  const meta = (
    <>
      <Chip size="small" label={filters.selectedClassLabel || 'No class'} sx={{ fontWeight: 700 }} />
      <Chip size="small" label={academicYear || '—'} sx={{ fontWeight: 700, bgcolor: '#f0fdfa', color: PRIMARY }} />
      <Chip size="small" label={formatTermLabel(term)} sx={{ fontWeight: 700 }} />
      <Chip
        size="small"
        label={reportKind === 'beginning' ? 'Beginning' : reportKind === 'midterm' ? 'Mid-Term' : 'Term'}
        sx={{ fontWeight: 700, bgcolor: '#fffbeb', color: '#92400e' }}
      />
    </>
  );

  const exportPdf = () => {
    if (!data) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    courseRankings.forEach((g, idx) => {
      if (idx > 0) doc.addPage();
      doc.setFontSize(13);
      doc.text(`${g.course.subject} — Student Ranking`, 14, 14);
      doc.setFontSize(9);
      doc.text(`${filters.selectedClassLabel || data.period.classLabel} · ${academicYear} · ${formatTermLabel(term)}`, 14, 20);
      autoTable(doc, {
        startY: 24,
        head: [['Rank', 'Admission No', 'Student', 'Gender', 'Score', 'Status']],
        body: g.rows.map((r) => [
          r.rank ?? '—',
          r.admissionNo ?? '—',
          r.name,
          r.gender ?? '—',
          r.average.toFixed(2),
          r.average < 50 ? 'Below 50' : r.rank != null && r.rank <= 3 ? 'Top 3' : 'Pass',
        ]),
        styles: { fontSize: 8 },
        headStyles: { fillColor: [15, 118, 110] },
      });
    });
    doc.save(`subject-rankings-${filters.selectedClassLabel || 'class'}-${term || academicYear}.pdf`);
  };

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2, md: 3 }, maxWidth: 1400, mx: 'auto' }}>
      <PerformancePageHeader
        title="Subject Rankings"
        subtitle="Rank students per individual course, with top performers and pass-status at a glance."
        meta={meta}
        actions={
          <>
            <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none', borderRadius: 2 }}>
              Print
            </Button>
            <Button variant="contained" startIcon={<FileDownloadOutlinedIcon />} onClick={exportPdf} sx={{ textTransform: 'none', borderRadius: 2, bgcolor: PRIMARY }}>
              PDF
            </Button>
          </>
        }
      />

      <PeriodFilterBar filters={filters} loading={loading}>
        <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 240 } }}>
          <InputLabel>Course</InputLabel>
          <Select label="Course" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            <MenuItem value="all">All courses</MenuItem>
            {(data?.courses ?? []).map((c) => (
              <MenuItem key={c.subjectId} value={c.subjectId}>{c.subject}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <Chip icon={<WorkspacePremiumOutlinedIcon />} label={`${courseRankings.length} ranking${courseRankings.length === 1 ? '' : 's'}`} variant="outlined" />
      </PeriodFilterBar>

      {loading && <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading && !data ? (
        <LoadingCards />
      ) : summary ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: 1.5, mb: 2 }}>
          <StatCard label="Courses" value={summary.courses} hint="Included in this ranking" tone="info" icon={<WorkspacePremiumOutlinedIcon fontSize="small" />} />
          <StatCard label="Students Ranked" value={summary.students} hint="With at least one mark" tone="success" icon={<GroupsOutlinedIcon fontSize="small" />} />
          <StatCard label="Average Score" value={summary.average != null ? `${summary.average.toFixed(1)}%` : '—'} hint="Across ranked marks" tone="default" icon={<InsightsOutlinedIcon fontSize="small" />} />
          <StatCard label="Below 50%" value={summary.below} hint="Marks needing support" tone={summary.below ? 'danger' : 'success'} icon={<EmojiEventsOutlinedIcon fontSize="small" />} />
        </Box>
      ) : null}

      {courseRankings.map((g) => {
        const podium = [g.rows.find((r) => r.rank === 1), g.rows.find((r) => r.rank === 2), g.rows.find((r) => r.rank === 3)].filter(Boolean) as Row[];
        return (
          <Paper key={g.course.subjectId} elevation={0} sx={{ p: { xs: 1.5, md: 2 }, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start', mb: 1.5 }}>
              <Box>
                <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>{g.course.subject}</Typography>
                <Typography sx={{ color: '#64748b', fontSize: '0.78rem' }}>
                  {g.rows.length} students ranked · Class average {g.average != null ? `${g.average.toFixed(1)}%` : '—'}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
                <Chip size="small" label={`Below 50: ${g.below}`} color={g.below ? 'error' : 'success'} variant="outlined" />
                {g.top ? <Chip size="small" icon={<EmojiEventsOutlinedIcon />} label={`Top: ${g.top.name.split(' ')[0]} (${g.top.average.toFixed(1)}%)`} sx={{ fontWeight: 700, bgcolor: '#fef9c3', color: '#854d0e' }} /> : null}
              </Box>
            </Box>

            {podium.length > 0 && (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' }, gap: 1, mb: 1.5 }}>
                {podium.map((r) => {
                  const s = rankStyle(r.rank);
                  return (
                    <Box
                      key={r.studentId}
                      sx={{ p: 1.25, borderRadius: 2, border: `1px solid ${s.border}`, bgcolor: s.bg, display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
                    >
                      <Box sx={{ fontWeight: 800, fontSize: '0.9rem', color: s.fg, minWidth: 22 }}>{r.rank}</Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography sx={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a' }} noWrap>{r.name}</Typography>
                        <Typography sx={{ fontSize: '0.68rem', color: '#64748b' }} noWrap>{r.admissionNo ?? 'No admission no'}</Typography>
                      </Box>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.85rem', color: s.fg }}>{r.average.toFixed(1)}%</Typography>
                    </Box>
                  );
                })}
              </Box>
            )}

            <TableContainer sx={{ overflowX: 'auto' }}>
              <Table size="small" sx={{ minWidth: 520 }}>
                <TableHead>
                  <TableRow>
                    {['Rank', 'Admission No', 'Student', 'Gender', 'Score', 'Status'].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', color: '#475569', bgcolor: '#f8fafc', py: 1, whiteSpace: 'nowrap' }}>
                        {h}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {g.rows.map((r) => {
                    const s = rankStyle(r.rank);
                    const color = scoreColor(r.average);
                    return (
                      <TableRow key={r.studentId} hover sx={r.rank != null && r.rank <= 3 ? { bgcolor: '#fcfdf7' } : undefined}>
                        <TableCell>
                          <Box sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 28, height: 24, px: 0.5, borderRadius: 1.25, bgcolor: s.bg, color: s.fg, border: `1px solid ${s.border}`, fontWeight: 800, fontSize: '0.72rem' }}>
                            {r.rank ?? '—'}
                          </Box>
                        </TableCell>
                        <TableCell sx={{ fontSize: '0.78rem', whiteSpace: 'nowrap' }}>{r.admissionNo ?? '—'}</TableCell>
                        <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a', minWidth: 150 }}>{r.name}</TableCell>
                        <TableCell sx={{ fontSize: '0.78rem' }}>{r.gender ?? '—'}</TableCell>
                        <TableCell sx={{ minWidth: 130 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <Box sx={{ flex: 1, height: 8, bgcolor: '#f1f5f9', borderRadius: 1, overflow: 'hidden' }}>
                              <Box sx={{ width: `${Math.max(0, Math.min(100, r.average))}%`, height: '100%', bgcolor: color, borderRadius: 1 }} />
                            </Box>
                            <Typography sx={{ fontWeight: 800, fontSize: '0.75rem', color, minWidth: 46, textAlign: 'right' }}>{r.average.toFixed(1)}%</Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          {r.average < 50 ? (
                            <Chip size="small" color="error" label="Below 50" />
                          ) : r.rank != null && r.rank <= 3 ? (
                            <Chip size="small" color="success" label="Top 3" />
                          ) : (
                            <Chip size="small" label="Pass" variant="outlined" />
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {g.rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} sx={{ py: 3, textAlign: 'center', color: '#64748b' }}>No marks entered for this course.</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        );
      })}

      {!loading && courseRankings.length === 0 && (
        <Alert severity="info">Select a class with marks to view subject rankings.</Alert>
      )}
    </Box>
  );
}
