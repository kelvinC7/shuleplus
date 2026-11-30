import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  Box,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Skeleton,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useOrgAcademicPeriod } from '@/contexts/academic-settings-context';
import { smListClasses } from '@/services/api';

export type SmClass = { id: string; name: string; stream?: string | null; category?: string | null };

export type PerformanceReportKind = 'beginning' | 'midterm' | 'standard';

export const PERFORMANCE_REPORT_KINDS: Array<{ value: PerformanceReportKind; label: string }> = [
  { value: 'beginning', label: 'Beginning' },
  { value: 'midterm', label: 'Mid-Term' },
  { value: 'standard', label: 'Term' },
];

export const PERFORMANCE_REPORTS = [
  { label: 'Overview', href: '/performance-analysis' },
  { label: 'Proclamation', href: '/performance/proclamation' },
  { label: 'Subject Achievement', href: '/performance/subject-achievement' },
  { label: 'Subject Rankings', href: '/performance/subject-rankings' },
  { label: 'Detailed Marks', href: '/performance/detailed-marks' },
];

/** Module-level cache so switching between performance pages is instant. */
let classesCache: SmClass[] | null = null;
let classesPromise: Promise<SmClass[]> | null = null;

function loadClasses(): Promise<SmClass[]> {
  if (classesCache) return Promise.resolve(classesCache);
  if (!classesPromise) {
    classesPromise = smListClasses()
      .then((rows: any) => {
        const mapped = (Array.isArray(rows) ? rows : []).map((r: any) => ({
          id: String(r.id),
          name: String(r.name ?? r.className ?? 'Class'),
          stream: r.stream ?? null,
          category: r.category ?? r.grade?.name ?? null,
        }));
        classesCache = mapped;
        return mapped;
      })
      .catch(() => {
        classesPromise = null;
        return [] as SmClass[];
      });
  }
  return classesPromise;
}

export function classLabel(c: SmClass) {
  const name = String(c.name ?? '').trim();
  const stream = String(c.stream ?? '').trim();
  if (!stream) return name;
  const last = name.split(/[\s/]+/).filter(Boolean).pop()?.toLowerCase();
  if (last === stream.toLowerCase()) return name;
  return `${name} ${stream}`.trim();
}

export function formatTermLabel(term: string | null | undefined) {
  const raw = String(term ?? '').trim();
  if (!raw) return 'Term';
  const m = raw.match(/^TERM[\s_-]*([IVX]+|\d+)$/i);
  if (m) return `Term ${m[1].toUpperCase()}`;
  return raw.replace(/_/g, ' ');
}

export function usePerformanceFilters(initialKind: PerformanceReportKind = 'standard') {
  const { settings, ready, academicYear, term, setAcademicYear, setTerm } = useOrgAcademicPeriod();
  const [searchParams] = useSearchParams();
  const kindParam = searchParams.get('kind');
  const resolvedKind: PerformanceReportKind =
    kindParam === 'beginning' || kindParam === 'midterm' || kindParam === 'standard' ? kindParam : initialKind;
  const [classes, setClasses] = useState<SmClass[]>(classesCache ?? []);
  const [classId, setClassId] = useState('');
  const [reportKind, setReportKind] = useState<PerformanceReportKind>(resolvedKind);

  useEffect(() => {
    let mounted = true;
    void loadClasses().then((rows) => {
      if (mounted) setClasses(rows);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!classId && classes.length) setClassId(classes[0].id);
  }, [classes, classId]);

  useEffect(() => {
    setReportKind(resolvedKind);
  }, [resolvedKind]);

  const academicYears = useMemo(() => {
    const list = [...(settings?.academicYears ?? [])];
    if (academicYear && !list.includes(academicYear)) list.unshift(academicYear);
    return list.length ? list : academicYear ? [academicYear] : [];
  }, [settings?.academicYears, academicYear]);

  const terms = useMemo(() => {
    const list = [...(settings?.terms ?? [])];
    if (term && !list.includes(term)) list.unshift(term);
    return list.length ? list : term ? [term] : [];
  }, [settings?.terms, term]);

  const selectedClass = classes.find((c) => c.id === classId) ?? null;

  return {
    settings,
    ready,
    classes,
    classId,
    setClassId,
    selectedClass,
    selectedClassLabel: selectedClass ? classLabel(selectedClass) : '',
    academicYear,
    setAcademicYear,
    academicYears,
    term,
    setTerm,
    terms,
    reportKind,
    setReportKind,
  };
}

export function PerformanceReportTabs() {
  const { pathname } = useLocation();
  return (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap', mb: 2 }}>
      {PERFORMANCE_REPORTS.map((r) => {
        const active = pathname === r.href || (r.href === '/performance-analysis' && pathname === '/performance-analysis');
        return (
          <Chip
            key={r.href}
            component={Link}
            to={r.href}
            clickable
            label={r.label}
            sx={{
              fontWeight: 700,
              fontSize: '0.75rem',
              borderRadius: 2,
              bgcolor: active ? '#0f766e' : '#fff',
              color: active ? '#fff' : '#334155',
              border: '1px solid',
              borderColor: active ? '#0f766e' : '#e2e8f0',
              '&:hover': { bgcolor: active ? '#0d6b63' : '#f8fafc' },
            }}
          />
        );
      })}
    </Box>
  );
}

export function PerformancePageHeader({
  title,
  subtitle,
  actions,
  meta,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <Box sx={{ mb: 2 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontSize: { xs: '1.35rem', md: '1.6rem' }, fontWeight: 800, color: '#0f172a', letterSpacing: '-0.02em' }}>
            {title}
          </Typography>
          <Typography sx={{ color: '#64748b', fontSize: '0.85rem', mt: 0.25 }}>{subtitle}</Typography>
          {meta ? <Box sx={{ mt: 1, display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>{meta}</Box> : null}
        </Box>
        {actions ? <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>{actions}</Box> : null}
      </Box>
      <PerformanceReportTabs />
    </Box>
  );
}

export function PeriodFilterBar({
  filters,
  children,
  loading,
}: {
  filters: ReturnType<typeof usePerformanceFilters>;
  children?: ReactNode;
  loading?: boolean;
}) {
  return (
    <Paper
      elevation={0}
      sx={{
        p: { xs: 1.5, md: 2 },
        mb: 2,
        border: '1px solid #e2e8f0',
        borderRadius: 3,
        background: 'linear-gradient(180deg,#ffffff 0%,#fbfdff 100%)',
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, mb: 1.5, flexWrap: 'wrap' }}>
        <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' }}>
          Stage
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={filters.reportKind}
          onChange={(_, value: PerformanceReportKind | null) => {
            if (value) filters.setReportKind(value);
          }}
          sx={{
            flexWrap: 'wrap',
            gap: 0.5,
            '& .MuiToggleButton-root': {
              textTransform: 'none',
              fontWeight: 700,
              fontSize: '0.78rem',
              px: 1.75,
              py: 0.6,
              borderRadius: '10px !important',
              border: '1px solid #e2e8f0',
              color: '#334155',
              bgcolor: '#fff',
              '&.Mui-selected': { bgcolor: '#0f766e', color: '#fff', borderColor: '#0f766e' },
              '&.Mui-selected:hover': { bgcolor: '#0d6b63' },
            },
          }}
        >
          {PERFORMANCE_REPORT_KINDS.map((k) => (
            <ToggleButton key={k.value} value={k.value} disabled={loading}>
              {k.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      </Box>

      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' },
          gap: 1.5,
        }}
      >
        <FormControl size="small" fullWidth>
          <InputLabel>Class</InputLabel>
          <Select label="Class" value={filters.classId} onChange={(e) => filters.setClassId(e.target.value)} disabled={loading}>
            {filters.classes.map((c) => (
              <MenuItem key={c.id} value={c.id}>{classLabel(c)}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" fullWidth>
          <InputLabel>Academic Year</InputLabel>
          <Select label="Academic Year" value={filters.academicYear} onChange={(e) => filters.setAcademicYear(e.target.value)}>
            {filters.academicYears.map((y) => (
              <MenuItem key={y} value={y}>{y}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" fullWidth>
          <InputLabel>Term</InputLabel>
          <Select label="Term" value={filters.term} onChange={(e) => filters.setTerm(e.target.value)}>
            {filters.terms.map((t) => (
              <MenuItem key={t} value={t}>{formatTermLabel(t)}</MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>
      {children ? (
        <Box sx={{ display: 'flex', gap: 1.25, mt: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>{children}</Box>
      ) : null}
    </Paper>
  );
}

export function StatCard({
  label,
  value,
  hint,
  tone = 'default',
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  icon?: ReactNode;
}) {
  const palette: Record<string, { bg: string; fg: string; ring: string }> = {
    default: { bg: '#f8fafc', fg: '#0f172a', ring: '#e2e8f0' },
    success: { bg: '#ecfdf5', fg: '#047857', ring: '#a7f3d0' },
    warning: { bg: '#fffbeb', fg: '#b45309', ring: '#fde68a' },
    danger: { bg: '#fef2f2', fg: '#b91c1c', ring: '#fecaca' },
    info: { bg: '#eff6ff', fg: '#1d4ed8', ring: '#bfdbfe' },
  };
  const p = palette[tone];
  return (
    <Paper
      elevation={0}
      sx={{
        p: 1.75,
        borderRadius: 3,
        border: `1px solid ${p.ring}`,
        bgcolor: p.bg,
        display: 'flex',
        flexDirection: 'column',
        gap: 0.5,
        minHeight: 92,
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        <Typography sx={{ fontSize: '0.7rem', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' }}>
          {label}
        </Typography>
        {icon ? <Box sx={{ color: p.fg, display: 'flex' }}>{icon}</Box> : null}
      </Box>
      <Typography sx={{ fontSize: { xs: '1.25rem', md: '1.45rem' }, fontWeight: 800, color: p.fg, lineHeight: 1.15 }}>
        {value}
      </Typography>
      {hint ? <Typography sx={{ fontSize: '0.72rem', color: '#64748b' }}>{hint}</Typography> : null}
    </Paper>
  );
}

export function LoadingCards() {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: 1.5, mb: 2 }}>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} variant="rounded" height={92} sx={{ borderRadius: 3 }} />
      ))}
    </Box>
  );
}

export function scoreColor(pct: number | null, passMark = 50) {
  if (pct == null) return '#94a3b8';
  if (pct >= 80) return '#047857';
  if (pct >= passMark) return '#0f766e';
  if (pct >= passMark - 10) return '#b45309';
  return '#b91c1c';
}
