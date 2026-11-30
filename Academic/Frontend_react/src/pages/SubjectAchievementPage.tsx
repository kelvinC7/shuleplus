import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  LinearProgress,
  Paper,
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
import FemaleOutlinedIcon from '@mui/icons-material/FemaleOutlined';
import MaleOutlinedIcon from '@mui/icons-material/MaleOutlined';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import WarningAmberOutlinedIcon from '@mui/icons-material/WarningAmberOutlined';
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
const BOYS = '#2563eb';
const GIRLS = '#db2777';

const RANGES = [
  { label: '100–90', min: 90, max: 100, cls: 'Outstanding', color: '#047857' },
  { label: '89–80', min: 80, max: 89.999, cls: 'Very Good', color: '#0f766e' },
  { label: '79–70', min: 70, max: 79.999, cls: 'Good', color: '#0891b2' },
  { label: '69–60', min: 60, max: 69.999, cls: 'Satisfactory', color: '#2563eb' },
  { label: '59–50', min: 50, max: 59.999, cls: 'Average', color: '#b45309' },
  { label: '49–40', min: 40, max: 49.999, cls: 'Weak', color: '#dc2626' },
  { label: '39–0', min: 0, max: 39.999, cls: 'Very Weak', color: '#991b1b' },
];

function normGender(g?: string | null): 'M' | 'F' | 'O' {
  const v = String(g ?? '').toLowerCase();
  if (v.startsWith('m')) return 'M';
  if (v.startsWith('f')) return 'F';
  return 'O';
}

export default function SubjectAchievementPage() {
  const filters = usePerformanceFilters('standard');
  const { classId, academicYear, term, reportKind } = filters;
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
      setError(e?.response?.data?.message || e?.message || 'Failed to load subject achievement');
    } finally {
      setLoading(false);
    }
  }, [classId, academicYear, term, reportKind]);

  useEffect(() => {
    void load();
  }, [load]);

  const subjectStats = useMemo(() => {
    if (!data) return [];
    return data.courses.map((course) => {
      const cells = data.students
        .map((s) => {
          const cell = s.subjects.find((x) => x.subjectId === course.subjectId);
          const pct = cell?.status === 'entered' ? cell.percentage : null;
          return { gender: normGender(s.gender), pct };
        })
        .filter((c): c is { gender: 'M' | 'F' | 'O'; pct: number } => c.pct != null);

      const byRange = RANGES.map((r) => {
        const inRange = cells.filter((c) => c.pct >= r.min && c.pct <= r.max);
        const boys = inRange.filter((c) => c.gender === 'M').length;
        const girls = inRange.filter((c) => c.gender === 'F').length;
        return { ...r, boys, girls, total: boys + girls };
      });

      const boys = cells.filter((c) => c.gender === 'M');
      const girls = cells.filter((c) => c.gender === 'F');
      const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
      const boysAvg = avg(boys.map((c) => c.pct));
      const girlsAvg = avg(girls.map((c) => c.pct));
      const overall = avg(cells.map((c) => c.pct));
      const below50 = cells.filter((c) => c.pct < 50).length;
      const maxCount = Math.max(1, ...byRange.map((r) => Math.max(r.boys, r.girls)));

      return {
        course,
        byRange,
        boysCount: boys.length,
        girlsCount: girls.length,
        boysAvg,
        girlsAvg,
        overall,
        below50,
        assessed: cells.length,
        highest: cells.length ? Math.max(...cells.map((c) => c.pct)) : null,
        lowest: cells.length ? Math.min(...cells.map((c) => c.pct)) : null,
        maxCount,
      };
    });
  }, [data]);

  const overallStats = useMemo(() => {
    if (!data) return null;
    const boys: number[] = [];
    const girls: number[] = [];
    for (const s of data.students) {
      for (const sub of s.subjects) {
        if (sub.status !== 'entered' || sub.percentage == null) continue;
        const g = normGender(s.gender);
        if (g === 'M') boys.push(sub.percentage);
        else if (g === 'F') girls.push(sub.percentage);
      }
    }
    const avg = (arr: number[]) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
    return {
      boysAvg: avg(boys),
      girlsAvg: avg(girls),
      overall: avg([...boys, ...girls]),
      subjects: subjectStats.length,
      assessed: subjectStats.reduce((s, x) => s + x.assessed, 0),
      below50: subjectStats.reduce((s, x) => s + x.below50, 0),
    };
  }, [data, subjectStats]);

  const studentMatrix = useMemo(() => {
    if (!data) return [];
    return [...data.students]
      .sort((a, b) => (b.average ?? -1) - (a.average ?? -1) || a.name.localeCompare(b.name))
      .map((s) => ({
        student: s,
        cells: data.courses.map((c) => s.subjects.find((x) => x.subjectId === c.subjectId) ?? null),
      }));
  }, [data]);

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
    subjectStats.forEach((s, idx) => {
      if (idx > 0) doc.addPage();
      doc.setFontSize(13);
      doc.text(`${s.course.subject} — Achievement Analysis`, 14, 14);
      doc.setFontSize(9);
      doc.text(
        `${filters.selectedClassLabel || data.period.classLabel} · ${academicYear} · ${formatTermLabel(term)} · ${s.assessed} assessed`,
        14,
        20,
      );
      autoTable(doc, {
        startY: 24,
        head: [['Score Range', 'Classification', 'Boys', 'Girls', 'Total', '% Share']],
        body: [
          ...s.byRange.map((r) => [
            r.label,
            r.cls,
            String(r.boys),
            String(r.girls),
            String(r.total),
            s.assessed ? `${((r.total / s.assessed) * 100).toFixed(1)}%` : '0%',
          ]),
          ['Total', '', String(s.boysCount), String(s.girlsCount), String(s.assessed), '100%'],
        ],
        styles: { fontSize: 8 },
        headStyles: { fillColor: [15, 118, 110] },
      });
      const endY = (doc as any).lastAutoTable?.finalY ?? 40;
      doc.setFontSize(9);
      doc.text(
        `Boys Avg: ${s.boysAvg?.toFixed(1) ?? '—'}%   Girls Avg: ${s.girlsAvg?.toFixed(1) ?? '—'}%   Overall: ${
          s.overall?.toFixed(1) ?? '—'
        }%   Highest: ${s.highest ?? '—'}   Lowest: ${s.lowest ?? '—'}   Below 50: ${s.below50}`,
        14,
        endY + 8,
      );
    });
    doc.save(`subject-achievement-${filters.selectedClassLabel || 'class'}-${term || academicYear}.pdf`);
  };

  return (
    <Box sx={{ p: { xs: 1.5, sm: 2, md: 3 }, maxWidth: 1500, mx: 'auto' }}>
      <PerformancePageHeader
        title="Subject Achievement Analysis"
        subtitle="Boys vs girls performance per subject, broken down by configurable score ranges."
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

      <PeriodFilterBar filters={filters} loading={loading} />

      {loading && <LinearProgress sx={{ mb: 2, borderRadius: 1 }} />}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading && !data ? (
        <LoadingCards />
      ) : overallStats ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: 1.5, mb: 2 }}>
          <StatCard
            label="Boys Average"
            value={overallStats.boysAvg != null ? `${overallStats.boysAvg.toFixed(1)}%` : '—'}
            hint="Across all subjects"
            tone="info"
            icon={<MaleOutlinedIcon fontSize="small" />}
          />
          <StatCard
            label="Girls Average"
            value={overallStats.girlsAvg != null ? `${overallStats.girlsAvg.toFixed(1)}%` : '—'}
            hint="Across all subjects"
            tone="warning"
            icon={<FemaleOutlinedIcon fontSize="small" />}
          />
          <StatCard
            label="Overall Average"
            value={overallStats.overall != null ? `${overallStats.overall.toFixed(1)}%` : '—'}
            hint={`${overallStats.subjects} subjects · ${overallStats.assessed} marks`}
            tone="success"
            icon={<InsightsOutlinedIcon fontSize="small" />}
          />
          <StatCard
            label="Below 50%"
            value={overallStats.below50}
            hint="Marks below pass mark"
            tone={overallStats.below50 ? 'danger' : 'success'}
            icon={<WarningAmberOutlinedIcon fontSize="small" />}
          />
        </Box>
      ) : null}

      {subjectStats.length > 0 && (
        <Paper elevation={0} sx={{ mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3, overflow: 'hidden' }}>
          <Box sx={{ px: { xs: 1.5, md: 2 }, py: 1.5, borderBottom: `1px solid ${BORDER}`, bgcolor: '#f8fafc' }}>
            <Typography sx={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>Class subject summary</Typography>
            <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>
              Boys, girls and overall achievement per subject for {filters.selectedClassLabel || 'the selected class'}.
            </Typography>
          </Box>
          <TableContainer sx={{ overflowX: 'auto' }}>
            <Table size="small" sx={{ minWidth: 760 }}>
              <TableHead>
                <TableRow>
                  {['Subject', 'Teacher', 'Assessed', 'Boys', 'Girls', 'Overall', 'Highest', 'Lowest', 'Below 50'].map((h) => (
                    <TableCell
                      key={h}
                      sx={{
                        fontWeight: 800,
                        fontSize: '0.68rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.03em',
                        color: '#475569',
                        bgcolor: '#fff',
                        whiteSpace: 'nowrap',
                        py: 1,
                        textAlign: ['Assessed', 'Boys', 'Girls', 'Overall', 'Highest', 'Lowest', 'Below 50'].includes(h) ? 'center' : 'left',
                      }}
                    >
                      {h}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {subjectStats.map((s) => (
                  <TableRow key={s.course.subjectId} hover>
                    <TableCell sx={{ fontWeight: 700, fontSize: '0.8rem', color: '#0f172a', whiteSpace: 'nowrap' }}>{s.course.subject}</TableCell>
                    <TableCell sx={{ fontSize: '0.75rem', color: '#64748b', whiteSpace: 'nowrap' }}>{s.course.teacherName || '—'}</TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.78rem', fontWeight: 700 }}>{s.assessed}</TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.78rem', fontWeight: 700, color: BOYS }}>{s.boysAvg != null ? `${s.boysAvg.toFixed(1)}%` : '—'}</TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.78rem', fontWeight: 700, color: GIRLS }}>{s.girlsAvg != null ? `${s.girlsAvg.toFixed(1)}%` : '—'}</TableCell>
                    <TableCell sx={{ textAlign: 'center', minWidth: 110 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                        <Box sx={{ flex: 1, height: 7, bgcolor: '#f1f5f9', borderRadius: 1, overflow: 'hidden' }}>
                          <Box
                            sx={{
                              width: `${Math.max(0, Math.min(100, s.overall ?? 0))}%`,
                              height: '100%',
                              bgcolor: scoreColor(s.overall),
                              borderRadius: 1,
                            }}
                          />
                        </Box>
                        <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: scoreColor(s.overall), minWidth: 44, textAlign: 'right' }}>
                          {s.overall != null ? `${s.overall.toFixed(1)}%` : '—'}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.78rem', color: '#047857', fontWeight: 700 }}>{s.highest ?? '—'}</TableCell>
                    <TableCell sx={{ textAlign: 'center', fontSize: '0.78rem', color: '#b91c1c', fontWeight: 700 }}>{s.lowest ?? '—'}</TableCell>
                    <TableCell sx={{ textAlign: 'center' }}>
                      <Chip
                        size="small"
                        label={s.below50}
                        color={s.below50 ? 'error' : 'success'}
                        variant={s.below50 ? 'filled' : 'outlined'}
                        sx={{ fontWeight: 800, height: 22 }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {subjectStats.map((s) => (
        <Paper
          key={s.course.subjectId}
          elevation={0}
          sx={{ p: { xs: 1.5, md: 2 }, mb: 2, border: `1px solid ${BORDER}`, borderRadius: 3 }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap', alignItems: 'flex-start', mb: 1.5 }}>
            <Box>
              <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: '#0f172a' }}>{s.course.subject}</Typography>
              <Typography sx={{ color: '#64748b', fontSize: '0.78rem' }}>
                {s.assessed} students assessed · {s.course.teacherName ? `Teacher: ${s.course.teacherName}` : 'No teacher assigned'}
              </Typography>
            </Box>
            <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
              <Chip size="small" label={`Overall ${s.overall != null ? `${s.overall.toFixed(1)}%` : '—'}`} sx={{ fontWeight: 800, bgcolor: '#f0fdfa', color: PRIMARY }} />
              <Chip size="small" icon={<MaleOutlinedIcon />} label={s.boysAvg != null ? `${s.boysAvg.toFixed(1)}%` : '—'} sx={{ fontWeight: 700, bgcolor: '#eff6ff', color: BOYS }} />
              <Chip size="small" icon={<FemaleOutlinedIcon />} label={s.girlsAvg != null ? `${s.girlsAvg.toFixed(1)}%` : '—'} sx={{ fontWeight: 700, bgcolor: '#fdf2f8', color: GIRLS }} />
            </Box>
          </Box>

          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.1fr 1fr' }, gap: 2 }}>
            <Box>
              <Box sx={{ display: 'flex', gap: 2, mb: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Box sx={{ width: 10, height: 10, borderRadius: 0.5, bgcolor: BOYS }} />
                  <Typography sx={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>Boys ({s.boysCount})</Typography>
                </Box>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  <Box sx={{ width: 10, height: 10, borderRadius: 0.5, bgcolor: GIRLS }} />
                  <Typography sx={{ fontSize: '0.72rem', color: '#475569', fontWeight: 700 }}>Girls ({s.girlsCount})</Typography>
                </Box>
              </Box>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                {s.byRange.map((r) => (
                  <Box key={r.label} sx={{ display: 'grid', gridTemplateColumns: '62px 1fr', gap: 1, alignItems: 'center' }}>
                    <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', textAlign: 'right' }}>{r.label}</Typography>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.35 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                        <Box sx={{ flex: 1, height: 9, bgcolor: '#f1f5f9', borderRadius: 1, overflow: 'hidden' }}>
                          <Box sx={{ width: `${(r.boys / s.maxCount) * 100}%`, height: '100%', bgcolor: BOYS, borderRadius: 1, transition: 'width .3s' }} />
                        </Box>
                        <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: BOYS, width: 18 }}>{r.boys}</Typography>
                      </Box>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                        <Box sx={{ flex: 1, height: 9, bgcolor: '#f1f5f9', borderRadius: 1, overflow: 'hidden' }}>
                          <Box sx={{ width: `${(r.girls / s.maxCount) * 100}%`, height: '100%', bgcolor: GIRLS, borderRadius: 1, transition: 'width .3s' }} />
                        </Box>
                        <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: GIRLS, width: 18 }}>{r.girls}</Typography>
                      </Box>
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>

            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small" sx={{ minWidth: 360 }}>
                <TableHead>
                  <TableRow>
                    {['Score range', 'Class.', 'Boys', 'Girls', 'Total', '%'].map((h) => (
                      <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', color: '#475569', bgcolor: '#f8fafc', py: 1 }}>
                        {h}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {s.byRange.map((r) => (
                    <TableRow key={r.label} hover>
                      <TableCell sx={{ fontWeight: 700, fontSize: '0.75rem', py: 0.75 }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                          <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: r.color }} />
                          {r.label}
                        </Box>
                      </TableCell>
                      <TableCell sx={{ fontSize: '0.72rem', color: '#475569', py: 0.75 }}>{r.cls}</TableCell>
                      <TableCell sx={{ fontWeight: 700, color: BOYS, fontSize: '0.75rem', py: 0.75 }}>{r.boys}</TableCell>
                      <TableCell sx={{ fontWeight: 700, color: GIRLS, fontSize: '0.75rem', py: 0.75 }}>{r.girls}</TableCell>
                      <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem', py: 0.75 }}>{r.total}</TableCell>
                      <TableCell sx={{ fontSize: '0.72rem', color: '#64748b', py: 0.75 }}>
                        {s.assessed ? `${((r.total / s.assessed) * 100).toFixed(0)}%` : '0%'}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow sx={{ bgcolor: '#f0fdfa' }}>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem', py: 0.75 }}>Total</TableCell>
                    <TableCell />
                    <TableCell sx={{ fontWeight: 800, color: BOYS, fontSize: '0.75rem', py: 0.75 }}>{s.boysCount}</TableCell>
                    <TableCell sx={{ fontWeight: 800, color: GIRLS, fontSize: '0.75rem', py: 0.75 }}>{s.girlsCount}</TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem', py: 0.75 }}>{s.assessed}</TableCell>
                    <TableCell sx={{ fontWeight: 800, fontSize: '0.75rem', py: 0.75 }}>100%</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </Box>
          </Box>

          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
            <Chip size="small" variant="outlined" label={`Highest ${s.highest ?? '—'}`} />
            <Chip size="small" variant="outlined" label={`Lowest ${s.lowest ?? '—'}`} />
            <Chip
              size="small"
              variant="outlined"
              color={s.below50 ? 'error' : 'success'}
              label={`Below 50: ${s.below50} (${s.assessed ? ((s.below50 / s.assessed) * 100).toFixed(1) : 0}%)`}
            />
          </Box>
        </Paper>
      ))}

      {studentMatrix.length > 0 && data && (
        <Paper elevation={0} sx={{ border: `1px solid ${BORDER}`, borderRadius: 3, overflow: 'hidden' }}>
          <Box sx={{ px: { xs: 1.5, md: 2 }, py: 1.5, borderBottom: `1px solid ${BORDER}`, bgcolor: '#f8fafc' }}>
            <Typography sx={{ fontWeight: 800, fontSize: '0.92rem', color: '#0f172a' }}>Student achievement matrix</Typography>
            <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>
              Every student against every subject · values are percentages · tap / scroll sideways on mobile.
            </Typography>
          </Box>
          <TableContainer sx={{ overflowX: 'auto', maxHeight: { md: '70vh' } }}>
            <Table size="small" stickyHeader sx={{ minWidth: 720 }}>
              <TableHead>
                <TableRow>
                  <TableCell
                    sx={{
                      position: 'sticky',
                      left: 0,
                      zIndex: 4,
                      bgcolor: '#f8fafc',
                      fontWeight: 800,
                      fontSize: '0.68rem',
                      textTransform: 'uppercase',
                      color: '#475569',
                      minWidth: 170,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Student
                  </TableCell>
                  {data.courses.map((c) => (
                    <TableCell
                      key={c.subjectId}
                      sx={{
                        bgcolor: '#f8fafc',
                        fontWeight: 800,
                        fontSize: '0.66rem',
                        textTransform: 'uppercase',
                        color: '#475569',
                        textAlign: 'center',
                        whiteSpace: 'nowrap',
                        minWidth: 74,
                      }}
                    >
                      {c.subject}
                    </TableCell>
                  ))}
                  <TableCell
                    sx={{
                      bgcolor: '#f0fdfa',
                      fontWeight: 800,
                      fontSize: '0.68rem',
                      textTransform: 'uppercase',
                      color: PRIMARY,
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                      minWidth: 86,
                    }}
                  >
                    Average
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {studentMatrix.map(({ student, cells }) => (
                  <TableRow key={student.studentId} hover>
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
                      {student.name}
                      <Typography component="span" sx={{ display: 'block', fontSize: '0.66rem', color: '#94a3b8', fontWeight: 500 }}>
                        {student.admissionNo ?? 'No admission no'}
                      </Typography>
                    </TableCell>
                    {cells.map((cell, i) => {
                      const entered = cell?.status === 'entered' && cell.percentage != null;
                      const pct = entered ? (cell?.percentage as number) : null;
                      const below = pct != null && pct < 50;
                      return (
                        <TableCell
                          key={data.courses[i].subjectId}
                          sx={{
                            textAlign: 'center',
                            fontSize: '0.75rem',
                            fontWeight: below ? 800 : 600,
                            color: pct == null ? '#94a3b8' : below ? '#b91c1c' : '#0f172a',
                            bgcolor: below ? '#fef2f2' : pct != null && pct >= 80 ? '#f0fdf4' : undefined,
                          }}
                        >
                          {pct != null ? pct.toFixed(0) : cell?.status === 'absent' ? 'ABS' : '—'}
                        </TableCell>
                      );
                    })}
                    <TableCell sx={{ textAlign: 'center', bgcolor: '#f8fafc', fontWeight: 800, fontSize: '0.78rem', color: scoreColor(student.average) }}>
                      {student.average != null ? `${student.average.toFixed(1)}%` : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}

      {!loading && subjectStats.length === 0 && (
        <Alert severity="info">Select a class with assessments to view subject achievement analysis.</Alert>
      )}
    </Box>
  );
}
