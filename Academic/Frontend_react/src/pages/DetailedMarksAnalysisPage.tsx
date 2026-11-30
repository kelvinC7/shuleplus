import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Drawer,
  FormControl,
  IconButton,
  InputAdornment,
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
  TextField,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
import PendingActionsOutlinedIcon from '@mui/icons-material/PendingActionsOutlined';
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
  scoreColor,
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

export default function DetailedMarksAnalysisPage() {
  const filters = usePerformanceFilters('standard');
  const { classId, academicYear, term, reportKind } = filters;
  const [passMark, setPassMark] = useState(50);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<RankedStudent | null>(null);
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
      setError(e?.response?.data?.message || e?.message || 'Failed to load detailed marks analysis');
    } finally {
      setLoading(false);
    }
  }, [classId, academicYear, term, reportKind]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const failedSubjects = useCallback(
    (s: ReportAnalysisStudent) => s.subjects.filter((x) => x.status === 'entered' && (x.percentage ?? 0) < passMark),
    [passMark],
  );

  const stats = useMemo(() => {
    const assessed = rows.filter((r) => r.average != null);
    const avg = assessed.length ? assessed.reduce((s, r) => s + (r.average ?? 0), 0) / assessed.length : null;
    const failing = assessed.filter((r) => (r.average ?? 0) < passMark).length;
    const incomplete = rows.filter((r) => r.missingCourses > 0 || r.average == null).length;
    return {
      average: avg,
      passRate: assessed.length ? ((assessed.length - failing) / assessed.length) * 100 : null,
      failing,
      incomplete,
      total: rows.length,
    };
  }, [rows, passMark]);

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
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFontSize(13);
    doc.text('DETAILED STUDENT MARKS ANALYSIS', 14, 14);
    doc.setFontSize(9);
    doc.text(
      `${filters.selectedClassLabel || data.period.classLabel} · ${academicYear} · ${formatTermLabel(term)} · Pass mark: ${passMark}%`,
      14,
      20,
    );
    const head = [['Rank', 'Admission No', 'Student', ...data.courses.map((c) => c.subject), 'Below Pass', 'Failed Subjects', 'Average', 'Status']];
    const body = rows.map((r) => {
      const failed = failedSubjects(r);
      return [
        r.rank ?? '—',
        r.admissionNo ?? '—',
        r.name,
        ...data.courses.map((c) => {
          const cell = r.subjects.find((s) => s.subjectId === c.subjectId);
          return cell?.status === 'entered' ? String(cell.percentage ?? '—') : cell?.status === 'absent' ? 'ABS' : '—';
        }),
        String(failed.length),
        failed.map((f) => `${f.subject} (${f.percentage})`).join(', ') || '—',
        r.average != null ? r.average.toFixed(2) : '—',
        r.average == null ? 'Incomplete' : r.average < passMark ? 'Needs Improvement' : 'Good',
      ];
    });
    autoTable(doc, {
      startY: 24,
      head,
      body,
      styles: { fontSize: 6, cellPadding: 1.5 },
      headStyles: { fillColor: [15, 118, 110] },
    });
    doc.save(`detailed-marks-${filters.selectedClassLabel || 'class'}-${term || academicYear}.pdf`);
  };

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2, md: 3 }, maxWidth: 1800, mx: 'auto' }}>
      <PerformancePageHeader
        title="Detailed Marks Analysis"
        subtitle="Every student, every subject, failed subjects and weakness analysis in one matrix."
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
        <TextField
          size="small"
          placeholder="Search student"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          sx={{ minWidth: { xs: '100%', sm: 220 } }}
          slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" /></InputAdornment> } }}
        />
        <TextField
          size="small"
          label="Pass mark %"
          type="number"
          value={passMark}
          onChange={(e) => setPassMark(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
          sx={{ width: { xs: '100%', sm: 130 } }}
        />
        <FormControl size="small" sx={{ minWidth: { xs: '100%', sm: 190 } }}>
          <InputLabel>Student status</InputLabel>
          <Select label="Student status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <MenuItem value="all">All students</MenuItem>
            <MenuItem value="good">Good performers</MenuItem>
            <MenuItem value="needs">Needs improvement</MenuItem>
            <MenuItem value="incomplete">Incomplete assessments</MenuItem>
          </Select>
        </FormControl>
      </PeriodFilterBar>

      {loading && <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading && !data ? (
        <LoadingCards />
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: 1.5, mb: 2 }}>
          <StatCard label="Class Average" value={stats.average != null ? `${stats.average.toFixed(1)}%` : '—'} hint={`${stats.total} students`} tone="success" icon={<InsightsOutlinedIcon fontSize="small" />} />
          <StatCard label="Pass Rate" value={stats.passRate != null ? `${stats.passRate.toFixed(0)}%` : '—'} hint={`Pass mark ${passMark}%`} tone={stats.passRate != null && stats.passRate >= 70 ? 'success' : 'warning'} icon={<TaskAltOutlinedIcon fontSize="small" />} />
          <StatCard label="Needs Support" value={stats.failing} hint="Below pass mark" tone={stats.failing ? 'danger' : 'success'} icon={<WarningAmberOutlinedIcon fontSize="small" />} />
          <StatCard label="Incomplete" value={stats.incomplete} hint="Missing marks" tone={stats.incomplete ? 'warning' : 'success'} icon={<PendingActionsOutlinedIcon fontSize="small" />} />
        </Box>
      )}

      <TableContainer
        component={Paper}
        elevation={0}
        sx={{ border: `1px solid ${BORDER}`, borderRadius: 3, overflowX: 'auto', maxHeight: { md: '70vh' } }}
      >
        <Table size="small" stickyHeader sx={{ minWidth: 720 }}>
          <TableHead>
            <TableRow>
              {['Rank', 'Admission No', 'Student', 'Gender', ...(data?.courses ?? []).map((c) => c.subject), 'Below', 'Failed Subjects', 'Average', 'Status'].map(
                (h, i) => (
                  <TableCell
                    key={`${h}-${i}`}
                    sx={{
                      fontWeight: 800,
                      fontSize: '0.68rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                      color: '#475569',
                      bgcolor: '#f8fafc',
                      whiteSpace: 'nowrap',
                      py: 1,
                      ...(i === 2
                        ? { position: 'sticky', left: 0, zIndex: 3, bgcolor: '#f8fafc', minWidth: 160 }
                        : {}),
                      ...(i >= 4 && i < 4 + (data?.courses.length ?? 0) ? { textAlign: 'center' } : {}),
                    }}
                  >
                    {h}
                  </TableCell>
                ),
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((r) => {
              const failed = failedSubjects(r);
              return (
                <TableRow key={r.studentId} hover sx={{ cursor: 'pointer' }} onClick={() => setSelected(r)}>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem' }}>{r.rank ?? '—'}</TableCell>
                  <TableCell sx={{ fontSize: '0.75rem', whiteSpace: 'nowrap' }}>{r.admissionNo ?? '—'}</TableCell>
                  <TableCell
                    sx={{
                      position: 'sticky',
                      left: 0,
                      zIndex: 2,
                      bgcolor: '#fff',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      color: '#0f172a',
                      whiteSpace: 'nowrap',
                      boxShadow: '1px 0 0 #eef2f7',
                    }}
                  >
                    {r.name}
                  </TableCell>
                  <TableCell sx={{ fontSize: '0.75rem' }}>{r.gender ?? '—'}</TableCell>
                  {(data?.courses ?? []).map((c) => {
                    const cell = r.subjects.find((s) => s.subjectId === c.subjectId);
                    const val = cell?.status === 'entered' ? cell.percentage : null;
                    const below = val != null && val < passMark;
                    return (
                      <TableCell
                        key={c.subjectId}
                        sx={{
                          textAlign: 'center',
                          fontWeight: below ? 800 : 600,
                          fontSize: '0.75rem',
                          color: below ? '#b91c1c' : val == null ? '#94a3b8' : '#0f172a',
                          bgcolor: below ? '#fef2f2' : undefined,
                        }}
                      >
                        {val != null ? val.toFixed(0) : cell?.status === 'absent' ? 'ABS' : '—'}
                      </TableCell>
                    );
                  })}
                  <TableCell sx={{ textAlign: 'center', fontWeight: 800, color: failed.length ? '#b91c1c' : '#047857', fontSize: '0.75rem' }}>
                    {failed.length}
                  </TableCell>
                  <TableCell sx={{ maxWidth: 220, fontSize: '0.7rem', color: failed.length ? '#991b1b' : '#64748b' }}>
                    {failed.length ? failed.map((f) => `${f.subject} (${f.percentage})`).join(', ') : '—'}
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, color: scoreColor(r.average, passMark), fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                    {r.average != null ? `${r.average.toFixed(2)}%` : '—'}
                  </TableCell>
                  <TableCell>
                    {r.average == null ? (
                      <Chip size="small" label="Incomplete" />
                    ) : r.average < passMark ? (
                      <Chip size="small" color="error" label="Needs Support" />
                    ) : (
                      <Chip size="small" color="success" label="Good" />
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={8 + (data?.courses.length ?? 0)} sx={{ py: 5, textAlign: 'center', color: '#64748b' }}>
                  No students found for the selected filters.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Typography sx={{ mt: 1, fontSize: '0.72rem', color: '#94a3b8' }}>
        Tip: scroll horizontally to see all subjects. Tap a student to open the full result breakdown.
      </Typography>

      <Drawer anchor="right" open={!!selected} onClose={() => setSelected(null)} slotProps={{ paper: { sx: { width: { xs: '100%', sm: 460 }, p: { xs: 2, sm: 2.5 } } } }}>
        {selected && (
          <Box>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2, gap: 1 }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800, fontSize: '1.15rem', color: '#0f172a' }} noWrap>{selected.name}</Typography>
                <Typography sx={{ color: '#64748b', fontSize: '0.8rem' }}>
                  {selected.admissionNo ?? 'No admission no'} · {selected.gender ?? '—'} · {filters.selectedClassLabel || data?.period.classLabel}
                </Typography>
              </Box>
              <IconButton onClick={() => setSelected(null)} size="small"><CloseIcon /></IconButton>
            </Box>

            <Paper elevation={0} sx={{ p: 2, mb: 2, borderRadius: 3, bgcolor: '#f0fdfa', border: '1px solid #ccfbf1' }}>
              <Typography sx={{ fontSize: '0.68rem', color: '#0f766e', fontWeight: 800, letterSpacing: '0.06em' }}>OVERALL AVERAGE</Typography>
              <Typography sx={{ fontSize: '2rem', fontWeight: 800, color: PRIMARY, lineHeight: 1.1 }}>
                {selected.average != null ? `${selected.average.toFixed(2)}%` : '—'}
              </Typography>
              <Typography sx={{ fontSize: '0.78rem', color: '#475569' }}>
                Rank {selected.rank ?? '—'} of {selected.classSize} · {failedSubjects(selected).length} subject(s) below {passMark}%
              </Typography>
              <Box sx={{ mt: 1, height: 8, bgcolor: '#ccfbf1', borderRadius: 1, overflow: 'hidden' }}>
                <Box sx={{ width: `${Math.max(0, Math.min(100, selected.average ?? 0))}%`, height: '100%', bgcolor: PRIMARY }} />
              </Box>
            </Paper>

            <Typography sx={{ fontWeight: 800, mb: 1, fontSize: '0.85rem' }}>Subject results</Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
              {selected.subjects.map((s) => {
                const below = s.status === 'entered' && (s.percentage ?? 0) < passMark;
                const color = below ? '#b91c1c' : scoreColor(s.percentage, passMark);
                return (
                  <Box key={s.subjectId} sx={{ p: 1.1, border: `1px solid ${BORDER}`, borderRadius: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, mb: 0.5 }}>
                      <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, color: '#0f172a' }}>{s.subject}</Typography>
                      <Typography sx={{ fontSize: '0.8rem', fontWeight: 800, color }}>
                        {s.status === 'entered' ? `${s.percentage}%` : s.status.toUpperCase()}
                      </Typography>
                    </Box>
                    <Box sx={{ height: 6, bgcolor: '#f1f5f9', borderRadius: 1, overflow: 'hidden' }}>
                      <Box sx={{ width: `${Math.max(0, Math.min(100, s.percentage ?? 0))}%`, height: '100%', bgcolor: color }} />
                    </Box>
                  </Box>
                );
              })}
            </Box>

            {failedSubjects(selected).length > 0 && (
              <Alert severity="warning" sx={{ mt: 2 }}>
                <Typography sx={{ fontWeight: 800, fontSize: '0.8rem' }}>Failed / below {passMark}%</Typography>
                <Typography sx={{ fontSize: '0.78rem' }}>
                  {failedSubjects(selected).map((f) => `${f.subject} (${f.percentage})`).join(', ')}
                </Typography>
              </Alert>
            )}

            <Box sx={{ display: 'flex', gap: 1, mt: 2 }}>
              <Button fullWidth variant="outlined" onClick={() => setSelected(null)} sx={{ textTransform: 'none', borderRadius: 2 }}>Close</Button>
            </Box>
          </Box>
        )}
      </Drawer>
    </Box>
  );
}
