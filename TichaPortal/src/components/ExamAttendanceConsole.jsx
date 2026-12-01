import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Badge from '@mui/material/Badge';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import { useTheme } from '@mui/material/styles';
import CloseIcon from '@mui/icons-material/Close';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import AssignmentLateOutlinedIcon from '@mui/icons-material/AssignmentLateOutlined';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import { useTpToast } from './TpToast.jsx';
import {
  fetchExaminationAttendance,
  markExaminationAttendance,
  reportExaminationAttendanceIssue,
} from '../services/teacherPortalApi';

const NAVY = '#000435';

const STATUS_OPTIONS = [
  { value: 'PRESENT', label: 'Present', icon: CheckCircleOutlinedIcon, color: '#059669', bg: '#ecfdf5', border: '#a7f3d0' },
  { value: 'ABSENT', label: 'Absent', icon: CancelOutlinedIcon, color: '#dc2626', bg: '#fef2f2', border: '#fecaca' },
  { value: 'LATE', label: 'Late', icon: AccessTimeOutlinedIcon, color: '#d97706', bg: '#fffbeb', border: '#fde68a' },
  { value: 'EXCUSED', label: 'Excused', icon: AssignmentLateOutlinedIcon, color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' },
];

function toDateKey(value) {
  if (!value) return '';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(value).slice(0, 10);
}

function fmtDate(value) {
  const k = toDateKey(value);
  if (!k) return '—';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, {
    weekday: 'short', day: '2-digit', month: 'short', year: 'numeric',
  });
}

function kigaliNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(hour) * 60 + Number(get('minute')),
  };
}

function withinExamWindow(att) {
  if (!att) return false;
  const now = kigaliNow();
  if (toDateKey(att.examDate) !== now.dateKey) return false;
  const [sh, sm] = String(att.startTime || (att.session === 'MORNING' ? '08:00' : '14:00')).split(':').map(Number);
  const [eh, em] = String(att.endTime || (att.session === 'MORNING' ? '10:00' : '16:00')).split(':').map(Number);
  return now.minutes >= (sh || 0) * 60 + (sm || 0) && now.minutes <= (eh || 0) * 60 + (em || 0);
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() || '').join('') || '?';
}

export default function ExamAttendanceConsole({ open, option, onClose }) {
  const toast = useTpToast();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [issueFor, setIssueFor] = useState(null);
  const [issueText, setIssueText] = useState('');
  const [issueSaving, setIssueSaving] = useState(false);
  const [issueError, setIssueError] = useState('');

  useEffect(() => {
    if (!open || !option) return;
    let cancelled = false;
    setLoading(true);
    setError('');
    setData(null);
    setSearch('');
    fetchExaminationAttendance({
      examinationListId: option.examinationListId,
      roomId: option.roomId,
      examDate: option.examDate,
      session: option.session,
      sessionCode: option.sessionCode,
    })
      .then((result) => {
        if (cancelled) return;
        const students = (result?.students || []).map((s) => ({
          ...s,
          status: s.status || 'PRESENT',
          issues: Array.isArray(s.issues) ? s.issues : [],
          issueCount: s.issueCount || (Array.isArray(s.issues) ? s.issues.length : 0),
        }));
        setData({ ...result, students, submitted: false });
      })
      .catch((e) => {
        if (!cancelled) setError(e?.response?.data?.message || e?.message || 'Failed to load attendance');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [open, option]);

  const inWindow = withinExamWindow(data);
  const locked = !inWindow || saving || !!data?.submitted;

  const counts = useMemo(() => {
    const base = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, issues: 0 };
    for (const s of data?.students || []) {
      if (base[s.status] !== undefined) base[s.status] += 1;
      base.issues += s.issueCount || 0;
    }
    return base;
  }, [data]);

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data?.students || [];
    return (data?.students || []).filter((s) =>
      `${s.studentName || ''} ${s.studentCode || ''} ${s.className || ''}`.toLowerCase().includes(q));
  }, [data, search]);

  function setStatus(studentId, status) {
    setData((prev) => prev ? {
      ...prev,
      students: prev.students.map((s) => s.studentId === studentId ? { ...s, status } : s),
    } : prev);
  }

  async function saveAttendance() {
    if (!data) return;
    setSaving(true);
    setError('');
    try {
      const saved = await markExaminationAttendance({
        examinationListId: data.examinationListId,
        roomId: data.roomId,
        examDate: data.examDate,
        session: data.session,
        sessionCode: data.sessionCode,
        records: (data.students || []).map((s) => ({ studentId: s.studentId, status: s.status || 'PRESENT', notes: s.notes || '' })),
      });
      setData({
        ...(saved || data),
        submitted: true,
        students: (saved?.students || data.students || []).map((s) => ({
          ...s,
          status: s.status || 'PRESENT',
          issues: Array.isArray(s.issues) ? s.issues : [],
          issueCount: s.issueCount || (Array.isArray(s.issues) ? s.issues.length : 0),
        })),
      });
      toast.success('Attendance saved successfully.');
    } catch (e) {
      const msg = e?.response?.data?.message || e?.message || 'Failed to save attendance';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  function openIssue(student) {
    setIssueFor(student);
    setIssueText('');
    setIssueError('');
  }

  async function submitIssue() {
    if (!issueFor || !data) return;
    if (!issueText.trim()) {
      setIssueError('Please describe the issue before submitting.');
      return;
    }
    setIssueSaving(true);
    setIssueError('');
    try {
      const created = await reportExaminationAttendanceIssue({
        examinationListId: data.examinationListId,
        roomId: data.roomId,
        examDate: data.examDate,
        session: data.session,
        sessionCode: data.sessionCode,
        studentId: issueFor.studentId,
        issueDescription: issueText.trim(),
      });
      setData((prev) => prev ? {
        ...prev,
        students: prev.students.map((s) => s.studentId === issueFor.studentId
          ? { ...s, issues: [created, ...(s.issues || [])], issueCount: (s.issueCount || 0) + 1, hasIssue: true }
          : s),
      } : prev);
      toast.success('Issue reported successfully. Attendance was not changed.');
      setIssueFor(null);
      setIssueText('');
    } catch (e) {
      const msg = e?.response?.data?.message || e?.message || 'Failed to report issue';
      setIssueError(msg);
    } finally {
      setIssueSaving(false);
    }
  }

  const subtitle = data
    ? `${data.roomName || option?.roomName || 'Room'} · ${fmtDate(data.examDate)} · ${data.sessionName || (data.session === 'MORNING' ? 'Morning' : 'Afternoon')} (${data.startTime}-${data.endTime})`
    : option ? `${option.roomName} · ${fmtDate(option.examDate)} · ${option.sessionName}` : '';

  return (
    <>
      <Dialog open={open} onClose={() => { if (!saving) onClose?.(); }} fullScreen>
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', bgcolor: '#f8fafc' }}>
          <Box sx={{ bgcolor: NAVY, color: '#fff', px: { xs: 2, sm: 3 }, py: { xs: 1.5, sm: 2 }, flexShrink: 0 }}>
            <Stack direction="row" spacing={1.5} alignItems="flex-start">
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800, fontSize: { xs: '1.05rem', sm: '1.3rem' }, lineHeight: 1.25 }}>
                  Exam Attendance
                </Typography>
                <Typography sx={{ fontSize: { xs: '0.78rem', sm: '0.88rem' }, color: 'rgba(255,255,255,0.78)', mt: 0.5 }}>
                  {subtitle}
                </Typography>
                {data?.examinationName || data?.listCode ? (
                  <Chip
                    size="small"
                    label={[data.examinationName, data.listCode].filter(Boolean).join(' · ')}
                    sx={{ mt: 1, bgcolor: 'rgba(255,255,255,0.14)', color: '#fff', fontWeight: 600, maxWidth: '100%' }}
                  />
                ) : null}
              </Box>
              <IconButton onClick={() => { if (!saving) onClose?.(); }} sx={{ color: '#fff' }} aria-label="Close attendance">
                <CloseIcon />
              </IconButton>
            </Stack>
            <Stack direction="row" spacing={1} sx={{ mt: 1.5, overflowX: 'auto', pb: 0.25 }}>
              {[
                { label: 'Present', value: counts.PRESENT, color: '#34d399' },
                { label: 'Absent', value: counts.ABSENT, color: '#f87171' },
                { label: 'Late', value: counts.LATE, color: '#fbbf24' },
                { label: 'Excused', value: counts.EXCUSED, color: '#93c5fd' },
                { label: 'Issues', value: counts.issues, color: '#f0abfc' },
              ].map((c) => (
                <Box key={c.label} sx={{ px: 1.25, py: 0.5, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.1)', whiteSpace: 'nowrap' }}>
                  <Typography component="span" sx={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.72)', mr: 0.6 }}>{c.label}</Typography>
                  <Typography component="span" sx={{ fontSize: '0.82rem', fontWeight: 800, color: c.color }}>{c.value}</Typography>
                </Box>
              ))}
            </Stack>
          </Box>

          <Box sx={{ px: { xs: 1.5, sm: 3 }, py: 1.25, bgcolor: '#fff', borderBottom: '1px solid #e2e8f0', flexShrink: 0 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
              <TextField
                size="small"
                fullWidth
                placeholder="Search student by name or admission no."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                InputProps={{ startAdornment: <SearchOutlinedIcon sx={{ color: '#94a3b8', mr: 1 }} /> }}
              />
              <Button
                variant="contained"
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveOutlinedIcon />}
                disabled={!data || loading || saving || locked}
                onClick={() => void saveAttendance()}
                sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, px: 2.5, whiteSpace: 'nowrap', display: { xs: 'none', sm: 'inline-flex' } }}
              >
                {saving ? 'Saving...' : data?.submitted ? 'Submitted' : 'Save Attendance'}
              </Button>
            </Stack>
          </Box>

          <Box sx={{ flex: 1, overflowY: 'auto', px: { xs: 1.25, sm: 3 }, py: 1.5 }}>
            {loading ? <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box> : null}
            {error ? <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert> : null}
            {data && !loading ? (
              <Alert severity={data.submitted ? 'info' : inWindow ? 'success' : 'warning'} sx={{ mb: 1.5, borderRadius: 2 }}>
                {data.submitted
                  ? 'Attendance has been submitted and is now locked.'
                  : inWindow
                    ? 'Select a status for each student, then save. Reported issues do not change attendance.'
                    : `Attendance can only be marked during exam time: ${toDateKey(data.examDate)} ${data.startTime}-${data.endTime}. You can still report issues.`}
              </Alert>
            ) : null}

            <Stack spacing={1}>
              {visibleStudents.map((s, index) => (
                <Paper key={s.studentId} variant="outlined" sx={{ p: { xs: 1.25, sm: 1.5 }, borderRadius: 2, borderColor: s.issueCount ? '#f0abfc' : '#e2e8f0' }}>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2 }} alignItems={{ sm: 'center' }}>
                    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                      <Avatar sx={{ bgcolor: NAVY, width: 38, height: 38, fontSize: '0.8rem', fontWeight: 700 }}>{initials(s.studentName)}</Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography sx={{ fontWeight: 700, color: '#0f172a', fontSize: { xs: '0.95rem', sm: '0.92rem' } }}>
                            {s.studentName}
                          </Typography>
                          {s.issueCount ? (
                            <Chip
                              size="small"
                              icon={<ReportProblemOutlinedIcon sx={{ fontSize: 15 }} />}
                              label={`${s.issueCount} issue${s.issueCount > 1 ? 's' : ''}`}
                              sx={{ bgcolor: '#fdf4ff', color: '#a21caf', fontWeight: 700, height: 22 }}
                            />
                          ) : null}
                        </Stack>
                        <Typography sx={{ fontSize: '0.76rem', color: '#64748b' }}>
                          {s.studentCode || 'No admission no.'}{s.className ? ` · ${s.className}` : ''} · #{index + 1}
                        </Typography>
                      </Box>
                    </Stack>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ width: { xs: '100%', sm: 'auto' } }}>
                      {STATUS_OPTIONS.map((o) => {
                        const active = (s.status || 'PRESENT') === o.value;
                        const Icon = o.icon;
                        return (
                          <Button
                            key={o.value}
                            size="small"
                            variant={active ? 'contained' : 'outlined'}
                            startIcon={<Icon sx={{ fontSize: 17 }} />}
                            disabled={locked}
                            onClick={() => setStatus(s.studentId, o.value)}
                            sx={{
                              flex: { xs: 1, sm: 'none' },
                              textTransform: 'none',
                              borderRadius: 2,
                              minWidth: { xs: 0, sm: 82 },
                              px: { xs: 0.75, sm: 1.25 },
                              py: 0.65,
                              fontSize: { xs: '0.72rem', sm: '0.76rem' },
                              fontWeight: 700,
                              color: active ? '#fff' : o.color,
                              bgcolor: active ? o.color : o.bg,
                              borderColor: active ? o.color : o.border,
                              '&:hover': { bgcolor: active ? o.color : o.bg, borderColor: o.color },
                              '&.Mui-disabled': { color: active ? '#fff' : '#94a3b8', bgcolor: active ? `${o.color}99` : '#f8fafc', borderColor: '#e2e8f0' },
                            }}
                          >
                            {o.label}
                          </Button>
                        );
                      })}
                      <Button
                        size="small"
                        variant="text"
                        startIcon={<Badge color="error" badgeContent={s.issueCount || 0} invisible={!s.issueCount}><ReportProblemOutlinedIcon sx={{ fontSize: 18 }} /></Badge>}
                        onClick={() => openIssue(s)}
                        sx={{ textTransform: 'none', fontWeight: 700, color: '#a21caf', minWidth: 0, px: 1 }}
                      >
                        Report Issue
                      </Button>
                    </Stack>
                  </Stack>
                  {s.issues?.length ? (
                    <Box sx={{ mt: 1, pl: { xs: 0, sm: 6 } }}>
                      <Typography sx={{ fontSize: '0.72rem', color: '#a21caf', fontWeight: 700 }}>
                        Latest: {s.issues[0].issueDescription}
                      </Typography>
                    </Box>
                  ) : null}
                </Paper>
              ))}
              {!visibleStudents.length && !loading ? (
                <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', color: '#64748b', borderRadius: 2 }}>
                  {search ? 'No students match your search.' : 'No students found for this room.'}
                </Paper>
              ) : null}
            </Stack>
          </Box>

          <Box sx={{ px: { xs: 1.5, sm: 3 }, py: 1.25, bgcolor: '#fff', borderTop: '1px solid #e2e8f0', flexShrink: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Button onClick={() => { if (!saving) onClose?.(); }} disabled={saving} sx={{ textTransform: 'none', color: '#475569' }}>
                Close
              </Button>
              <Box sx={{ flex: 1 }} />
              <Typography sx={{ fontSize: '0.76rem', color: '#64748b', display: { xs: 'none', md: 'block' } }}>
                {data?.students?.length || 0} student{(data?.students?.length || 0) === 1 ? '' : 's'} in this room
              </Typography>
              <Button
                variant="contained"
                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <SaveOutlinedIcon />}
                disabled={!data || loading || saving || locked}
                onClick={() => void saveAttendance()}
                sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, px: isMobile ? 3 : 3, py: 1 }}
              >
                {saving ? 'Saving...' : data?.submitted ? 'Submitted' : 'Save Attendance'}
              </Button>
            </Stack>
          </Box>
        </Box>
      </Dialog>

      <Dialog open={!!issueFor} onClose={() => { if (!issueSaving) setIssueFor(null); }} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 2, m: 1.5 } }}>
        <DialogTitle sx={{ fontWeight: 800, color: NAVY, pr: 6 }}>
          Report Issue
          <Typography sx={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 400 }}>
            Report an incident for this student. This does not change attendance or marks.
          </Typography>
        </DialogTitle>
        <DialogContent dividers>
          <Stack spacing={1.75}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField label="Student Name" value={issueFor?.studentName || ''} fullWidth size="small" InputProps={{ readOnly: true }} />
              <TextField label="Student ID / Admission No." value={issueFor?.studentCode || '—'} fullWidth size="small" InputProps={{ readOnly: true }} />
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
              <TextField
                label="Examination Session"
                value={data ? `${fmtDate(data.examDate)} · ${data.sessionName || data.session} (${data.startTime}-${data.endTime})` : ''}
                fullWidth
                size="small"
                InputProps={{ readOnly: true }}
              />
              <TextField label="Examination Room" value={data?.roomName || ''} fullWidth size="small" InputProps={{ readOnly: true }} />
            </Stack>
            <Divider />
            <TextField
              label="Issue Description"
              placeholder="Describe what happened. Include any relevant details."
              value={issueText}
              onChange={(e) => setIssueText(e.target.value)}
              multiline
              minRows={4}
              fullWidth
              required
              autoFocus
              error={!!issueError && !issueText.trim()}
              helperText={issueError || 'Required'}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => { if (!issueSaving) setIssueFor(null); }} disabled={issueSaving} sx={{ textTransform: 'none' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={issueSaving || !issueText.trim()}
            onClick={() => void submitIssue()}
            sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#a21caf', '&:hover': { bgcolor: '#86198f' } }}
          >
            {issueSaving ? 'Submitting...' : 'Submit Report'}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
