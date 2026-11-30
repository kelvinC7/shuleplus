import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import GroupsOutlinedIcon from '@mui/icons-material/GroupsOutlined';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getReportAnalysis } from '@/services/api';
import type { ReportAnalysisData, ReportAnalysisStudent } from '@/types/report-analysis';
import {
  LoadingCards,
  PerformancePageHeader,
  PeriodFilterBar,
  StatCard,
  formatTermLabel,
  usePerformanceFilters,
} from '@/components/performance/performance-filters';

const BORDER = '#e2e8f0';
const PRIMARY = '#0f766e';

type RankedStudent = ReportAnalysisStudent & { rank: number | null };

function competitionRank(rows: ReportAnalysisStudent[]): RankedStudent[] {
  let last: number | null = null;
  let rank = 0;
  return rows.map((r, i) => {
    const avg = r.average;
    if (avg == null) return { ...r, rank: null };
    if (last == null || avg !== last) {
      rank = i + 1;
      last = avg;
    }
    return { ...r, rank };
  });
}

function gradeFor(avg: number | null, bandLabel?: string | null) {
  if (bandLabel) return bandLabel;
  if (avg == null) return '—';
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

function rankBadge(rank: number | null) {
  if (rank == null) return { bg: '#f1f5f9', fg: '#64748b', border: '#e2e8f0' };
  if (rank === 1) return { bg: '#fef9c3', fg: '#854d0e', border: '#fde047' };
  if (rank === 2) return { bg: '#f1f5f9', fg: '#334155', border: '#cbd5e1' };
  if (rank === 3) return { bg: '#fff1e6', fg: '#9a3412', border: '#fdba74' };
  return { bg: '#fff', fg: '#334155', border: '#e2e8f0' };
}

export default function ProclamationListPage() {
  const filters = usePerformanceFilters('standard');
  const { classId, academicYear, term, reportKind } = filters;
  const [gender, setGender] = useState('all');
  const status = 'all' as const;
  const [includeIncomplete, setIncludeIncomplete] = useState(true);
  const [q, setQ] = useState('');
  const [data, setData] = useState<ReportAnalysisData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!classId || !academicYear) return;
    setLoading(true);
    setError(null);
    try {
      const d = await getReportAnalysis({ classId, academicYear, term: term || undefined, reportKind, status });
      setData(d);
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load proclamation');
    } finally {
      setLoading(false);
    }
  }, [classId, academicYear, term, reportKind, status]);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    let list = [...(data?.students ?? [])];
    if (!includeIncomplete) list = list.filter((s) => s.average != null && s.missingCourses === 0);
    if (gender !== 'all') list = list.filter((s) => String(s.gender ?? '').toLowerCase().startsWith(gender));
    if (q.trim()) {
      const qq = q.toLowerCase();
      list = list.filter(
        (s) => s.name.toLowerCase().includes(qq) || String(s.admissionNo ?? '').toLowerCase().includes(qq),
      );
    }
    list.sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name));
    return competitionRank(list);
  }, [data, includeIncomplete, gender, q]);

  const stats = useMemo(() => {
    const assessed = rows.filter((r) => r.average != null);
    const avg = assessed.length ? assessed.reduce((s, r) => s + (r.average ?? 0), 0) / assessed.length : null;
    const complete = rows.filter((r) => r.average != null && r.missingCourses === 0).length;
    return {
      average: avg,
      assessed: assessed.length,
      total: rows.length,
      complete,
      completion: rows.length ? (complete / rows.length) * 100 : 0,
      top: rows.find((r) => r.rank === 1) ?? null,
    };
  }, [rows]);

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
    doc.setFontSize(15);
    doc.text('STUDENT PROCLAMATION', 14, 15);
    doc.setFontSize(9);
    doc.text(
      `${filters.selectedClassLabel || data.period.classLabel} · ${academicYear} · ${formatTermLabel(term)} · ${
        reportKind === 'midterm' ? 'Mid-Term' : reportKind === 'beginning' ? 'Beginning' : 'Term'
      }`,
      14,
      21,
    );
    autoTable(doc, {
      startY: 25,
      head: [['Rank', 'Admission No', 'Student Name', 'Gender', 'Subjects', 'Total', 'Average', 'Grade', 'Remark']],
      body: rows.map((r) => [
        r.rank ?? '—',
        r.admissionNo ?? '—',
        r.name,
        r.gender ?? '—',
        r.coursesAssessed,
        r.totalMarks != null ? r.totalMarks.toFixed(2) : '—',
        r.average != null ? r.average.toFixed(2) : '—',
        gradeFor(r.average, r.band?.label),
        remarkFor(r.average),
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [15, 118, 110] },
    });
    doc.save(`proclamation-${filters.selectedClassLabel || 'class'}-${term || academicYear}.pdf`);
  };

  const exportCsv = () => {
    const header = ['Rank', 'Admission No', 'Student Name', 'Gender', 'Subjects', 'Total', 'Average', 'Grade', 'Remark'];
    const body = rows.map((r) => [
      r.rank ?? '',
      r.admissionNo ?? '',
      r.name,
      r.gender ?? '',
      r.coursesAssessed,
      r.totalMarks ?? '',
      r.average != null ? r.average.toFixed(2) : '',
      gradeFor(r.average, r.band?.label),
      remarkFor(r.average),
    ]);
    const csv = [header, ...body]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `proclamation-${filters.selectedClassLabel || 'class'}-${term || academicYear}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const podium = [rows.find((r) => r.rank === 1), rows.find((r) => r.rank === 2), rows.find((r) => r.rank === 3)].filter(
    Boolean,
  ) as RankedStudent[];

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2, md: 3 }, maxWidth: 1400, mx: 'auto' }}>
      <PerformancePageHeader
        title="Overall Proclamation"
        subtitle="Official ranking of students by overall average for the selected class and reporting period."
        meta={meta}
        actions={
          <>
            <Button variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} sx={{ textTransform: 'none', borderRadius: 2 }}>
              Print
            </Button>
            <Button variant="outlined" startIcon={<FileDownloadOutlinedIcon />} onClick={exportCsv} sx={{ textTransform: 'none', borderRadius: 2 }}>
              Excel
            </Button>
            <Button variant="contained" startIcon={<FileDownloadOutlinedIcon />} onClick={exportPdf} sx={{ textTransform: 'none', borderRadius: 2, bgcolor: PRIMARY }}>
              PDF
            </Button>
          </>
        }
      />

      <PeriodFilterBar filters={filters} loading={loading}>
        <TextField size="small" label="Search student / admission no" value={q} onChange={(e) => setQ(e.target.value)} sx={{ minWidth: { xs: '100%', sm: 260 } }} />
        <TextField
          select
          size="small"
          label="Gender"
          value={gender}
          onChange={(e) => setGender(e.target.value)}
          sx={{ minWidth: { xs: '100%', sm: 140 } }}
        >
          <MenuItem value="all">All</MenuItem>
          <MenuItem value="m">Boys</MenuItem>
          <MenuItem value="f">Girls</MenuItem>
        </TextField>
        <FormControlLabel control={<Switch checked={includeIncomplete} onChange={(e) => setIncludeIncomplete(e.target.checked)} />} label="Include incomplete students" />
        <Chip icon={<EmojiEventsOutlinedIcon />} label={`${rows.length} students`} color="success" variant="outlined" />
      </PeriodFilterBar>

      {loading && <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading && !data ? (
        <LoadingCards />
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: 1.5, mb: 2 }}>
          <StatCard
            label="Class Average"
            value={stats.average != null ? `${stats.average.toFixed(2)}%` : '—'}
            hint={`${stats.assessed} of ${stats.total} assessed`}
            tone="success"
            icon={<InsightsOutlinedIcon fontSize="small" />}
          />
          <StatCard
            label="Top Performer"
            value={stats.top ? stats.top.name.split(' ')[0] : '—'}
            hint={stats.top?.average != null ? `${stats.top.average.toFixed(2)}% average` : 'No marks yet'}
            tone="warning"
            icon={<WorkspacePremiumOutlinedIcon fontSize="small" />}
          />
          <StatCard
            label="Students"
            value={stats.total}
            hint={`${stats.complete} with complete marks`}
            tone="info"
            icon={<GroupsOutlinedIcon fontSize="small" />}
          />
          <StatCard
            label="Completion"
            value={`${stats.completion.toFixed(0)}%`}
            hint="Students with all courses marked"
            tone={stats.completion >= 80 ? 'success' : stats.completion >= 50 ? 'warning' : 'danger'}
            icon={<TaskAltOutlinedIcon fontSize="small" />}
          />
        </Box>
      )}

      {podium.length > 0 && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' }, gap: 1.5, mb: 2 }}>
          {podium.map((r) => {
            const b = rankBadge(r.rank);
            return (
              <Paper
                key={r.studentId}
                elevation={0}
                sx={{
                  p: 2,
                  borderRadius: 3,
                  border: `1px solid ${b.border}`,
                  background:
                    r.rank === 1
                      ? 'linear-gradient(135deg,#fffbeb 0%,#fef3c7 100%)'
                      : r.rank === 2
                        ? 'linear-gradient(135deg,#f8fafc 0%,#eef2f7 100%)'
                        : 'linear-gradient(135deg,#fff7ed 0%,#ffedd5 100%)',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
                  <Chip
                    size="small"
                    label={`${r.rank}${r.rank === 1 ? 'st' : r.rank === 2 ? 'nd' : 'rd'} Position`}
                    sx={{ fontWeight: 800, bgcolor: b.bg, color: b.fg, border: `1px solid ${b.border}` }}
                  />
                  <EmojiEventsOutlinedIcon sx={{ color: b.fg, opacity: 0.8 }} />
                </Box>
                <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }} noWrap>
                  {r.name}
                </Typography>
                <Typography sx={{ fontSize: '0.75rem', color: '#64748b' }} noWrap>
                  {r.admissionNo ?? 'No admission number'}
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 0.75, mt: 1 }}>
                  <Typography sx={{ fontSize: '1.5rem', fontWeight: 800, color: PRIMARY }}>
                    {r.average != null ? `${r.average.toFixed(2)}%` : '—'}
                  </Typography>
                  <Typography sx={{ fontSize: '0.75rem', color: '#64748b' }}>{remarkFor(r.average)}</Typography>
                </Box>
              </Paper>
            );
          })}
        </Box>
      )}

      <TableContainer component={Paper} elevation={0} sx={{ border: `1px solid ${BORDER}`, borderRadius: 3, overflowX: 'auto' }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {['Rank', 'Admission No', 'Student Name', 'Gender', 'Subjects', 'Total', 'Average', 'Grade', 'Remark'].map((h, i) => (
                <TableCell
                  key={h}
                  sx={{
                    fontWeight: 800,
                    fontSize: '0.72rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: '#475569',
                    bgcolor: '#f8fafc',
                    whiteSpace: 'nowrap',
                    ...([3, 4, 5, 8].includes(i) ? { display: { xs: 'none', md: 'table-cell' } } : {}),
                  }}
                >
                  {h}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r, idx) => {
              const b = rankBadge(r.rank);
              return (
                <TableRow
                  key={r.studentId}
                  hover
                  sx={{ bgcolor: idx % 2 ? '#fcfdff' : '#fff', '&:hover': { bgcolor: '#f0fdfa' } }}
                >
                  <TableCell>
                    <Box
                      sx={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minWidth: 30,
                        height: 26,
                        px: 0.75,
                        borderRadius: 1.5,
                        bgcolor: b.bg,
                        color: b.fg,
                        border: `1px solid ${b.border}`,
                        fontWeight: 800,
                        fontSize: '0.75rem',
                      }}
                    >
                      {r.rank ?? '—'}
                    </Box>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.admissionNo ?? '—'}</TableCell>
                  <TableCell sx={{ fontWeight: 700, color: '#0f172a', minWidth: 170 }}>{r.name}</TableCell>
                  <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>{r.gender ?? '—'}</TableCell>
                  <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>{r.coursesAssessed}</TableCell>
                  <TableCell sx={{ display: { xs: 'none', md: 'table-cell' } }}>
                    {r.totalMarks != null ? r.totalMarks.toFixed(2) : '—'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, color: PRIMARY, whiteSpace: 'nowrap' }}>
                    {r.average != null ? `${r.average.toFixed(2)}%` : '—'}
                  </TableCell>
                  <TableCell>
                    <Tooltip title={r.band?.label ?? remarkFor(r.average)}>
                      <Chip size="small" label={gradeFor(r.average, r.band?.label)} sx={{ fontWeight: 800, bgcolor: '#f1f5f9' }} />
                    </Tooltip>
                  </TableCell>
                  <TableCell sx={{ display: { xs: 'none', md: 'table-cell' }, color: '#475569' }}>{remarkFor(r.average)}</TableCell>
                </TableRow>
              );
            })}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} sx={{ py: 5, textAlign: 'center', color: '#64748b' }}>
                  No students found for the selected filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
