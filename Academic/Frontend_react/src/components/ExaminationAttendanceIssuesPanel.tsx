import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Pagination,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import SearchOutlinedIcon from '@mui/icons-material/SearchOutlined';
import FilterAltOutlinedIcon from '@mui/icons-material/FilterAltOutlined';
import RefreshOutlinedIcon from '@mui/icons-material/RefreshOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import ReportProblemOutlinedIcon from '@mui/icons-material/ReportProblemOutlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import CloseIcon from '@mui/icons-material/Close';
import IconButton from '@mui/material/IconButton';
import {
  listExaminationAttendanceIssues,
  type ExaminationAttendanceIssue,
} from '@/services/api';

const NAVY = '#000435';

function fmtDate(value?: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtDateTime(value?: string) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(undefined, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function statusChip(status: string) {
  const map: Record<string, { color: 'warning' | 'info' | 'success' | 'default'; label: string }> = {
    PENDING: { color: 'warning', label: 'Pending review' },
    UNDER_REVIEW: { color: 'info', label: 'Under review' },
    RESOLVED: { color: 'success', label: 'Resolved' },
  };
  const c = map[status] || { color: 'default' as const, label: status };
  return <Chip size="small" color={c.color} label={c.label} sx={{ fontWeight: 700 }} />;
}

function escapeHtml(value: string) {
  return String(value || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string));
}

export default function ExaminationAttendanceIssuesPanel({ examinationTypeId }: { examinationTypeId?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<ExaminationAttendanceIssue[]>([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, underReview: 0, resolved: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [filterOptions, setFilterOptions] = useState<{ rooms: any[]; sessions: any[] }>({ rooms: [], sessions: [] });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [roomId, setRoomId] = useState('');
  const [sessionKey, setSessionKey] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<ExaminationAttendanceIssue | null>(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const selectedSession = (filterOptions.sessions || []).find((s: any) => `${s.examDate}|${s.sessionCode}` === sessionKey);
      const data = await listExaminationAttendanceIssues({
        page,
        limit: 20,
        search: search || undefined,
        roomId: roomId || undefined,
        status: status || undefined,
        examinationTypeId: examinationTypeId || undefined,
        examDate: selectedSession?.examDate || undefined,
        sessionCode: selectedSession?.sessionCode || undefined,
      });
      setRows(data.rows || []);
      setStats(data.stats || { total: 0, pending: 0, underReview: 0, resolved: 0 });
      setPagination(data.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
      setFilterOptions((prev) => ({
        rooms: data.filters?.rooms?.length ? data.filters.rooms : prev.rooms,
        sessions: data.filters?.sessions?.length ? data.filters.sessions : prev.sessions,
      }));
    } catch (e: any) {
      setError(e?.response?.data?.message || e?.message || 'Failed to load reported issues');
      setRows([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [page, search, roomId, status, sessionKey, examinationTypeId]);

  useEffect(() => { setPage(1); }, [examinationTypeId]);

  function resetFilters() {
    setSearch(''); setSearchInput(''); setRoomId(''); setSessionKey(''); setStatus(''); setPage(1);
  }

  const statCards = useMemo(() => ([
    { label: 'Reported Issues', value: stats.total, tone: '#7c3aed' },
    { label: 'Pending', value: stats.pending, tone: '#d97706' },
    { label: 'Under Review', value: stats.underReview, tone: '#2563eb' },
    { label: 'Resolved', value: stats.resolved, tone: '#059669' },
  ]), [stats]);

  const exportRows = () => ({
    title: 'Examination Attendance Issues',
    headers: ['Student', 'Admission No.', 'Class', 'Room', 'Exam Date', 'Session', 'Issue', 'Reported By', 'Reported At', 'Status'],
    rows: rows.map((r) => [
      r.studentName,
      r.studentCode || '',
      r.className || '',
      r.roomName || '',
      String(r.examDate || '').slice(0, 10),
      r.sessionName || r.session,
      r.issueDescription,
      r.reportedByName || '',
      fmtDateTime(r.reportedAt),
      r.status,
    ]),
  });

  function downloadCsv() {
    const { title, headers, rows: body } = exportRows();
    const csv = [headers, ...body]
      .map((line) => line.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function printIssues() {
    const { title, headers, rows: body } = exportRows();
    const w = window.open('', '_blank');
    if (!w) return;
    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title>
      <style>body{font-family:Arial,sans-serif;padding:20px;color:#0f172a}h1{font-size:18px;margin:0 0 4px}p{font-size:12px;color:#64748b;margin:0 0 16px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:7px 8px;font-size:11px;text-align:left;vertical-align:top}th{background:#f1f5f9;text-transform:uppercase;letter-spacing:.03em}</style>
      </head><body><h1>${escapeHtml(title)}</h1><p>Generated ${escapeHtml(new Date().toLocaleString())}</p>
      <table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
      <tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  const sessionOptions = filterOptions.sessions || [];
  const roomOptions = filterOptions.rooms || [];

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ flexWrap: 'wrap' }}>
        {statCards.map((c) => (
          <Paper key={c.label} elevation={0} sx={{ p: 1.75, border: '1px solid #e2e8f0', borderRadius: 3, bgcolor: '#fff', flex: 1, minWidth: 150 }}>
            <Stack direction="row" spacing={1.25} alignItems="center">
              <Box sx={{ width: 38, height: 38, borderRadius: 2, bgcolor: `${c.tone}16`, color: c.tone, display: 'grid', placeItems: 'center' }}>
                <ReportProblemOutlinedIcon sx={{ fontSize: 20 }} />
              </Box>
              <Box>
                <Typography sx={{ fontSize: '1.35rem', fontWeight: 800, color: NAVY, lineHeight: 1.1 }}>{c.value}</Typography>
                <Typography sx={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{c.label}</Typography>
              </Box>
            </Stack>
          </Paper>
        ))}
      </Stack>

      <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 3, overflow: 'hidden', bgcolor: '#fff' }}>
        <Box sx={{ p: 2, borderBottom: '1px solid #e2e8f0', bgcolor: '#fbfdff' }}>
          <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.5} alignItems={{ lg: 'center' }} justifyContent="space-between">
            <Stack direction="row" spacing={1} alignItems="center">
              <FilterAltOutlinedIcon sx={{ color: '#64748b', fontSize: 20 }} />
              <Typography sx={{ fontWeight: 700, color: NAVY, fontSize: '0.95rem' }}>Filters</Typography>
            </Stack>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button size="small" variant="outlined" startIcon={<RefreshOutlinedIcon />} onClick={() => void load()} sx={{ textTransform: 'none', borderRadius: 2 }}>Refresh</Button>
              <Button size="small" variant="text" onClick={resetFilters} sx={{ textTransform: 'none', color: '#64748b' }}>Clear</Button>
              <Button size="small" variant="outlined" startIcon={<DownloadOutlinedIcon />} onClick={downloadCsv} disabled={!rows.length} sx={{ textTransform: 'none', borderRadius: 2 }}>Export CSV</Button>
              <Button size="small" variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={printIssues} disabled={!rows.length} sx={{ textTransform: 'none', borderRadius: 2 }}>Print</Button>
            </Stack>
          </Stack>
          <Box sx={{ mt: 1.5, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(4, 1fr)' }, gap: 1.25 }}>
            <TextField
              size="small"
              placeholder="Search student, admission no., issue..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') { setPage(1); setSearch(searchInput.trim()); } }}
              InputProps={{ startAdornment: <InputAdornment position="start"><SearchOutlinedIcon sx={{ fontSize: 18, color: '#94a3b8' }} /></InputAdornment> }}
            />
            <FormControl size="small"><InputLabel>Session</InputLabel>
              <Select label="Session" value={sessionKey} onChange={(e) => { setSessionKey(String(e.target.value)); setPage(1); }}>
                <MenuItem value="">All sessions</MenuItem>
                {sessionOptions.map((s: any) => (
                  <MenuItem key={`${s.examDate}|${s.sessionCode}`} value={`${s.examDate}|${s.sessionCode}`}>
                    {fmtDate(s.examDate)} · {s.sessionName || s.session}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl size="small"><InputLabel>Room</InputLabel>
              <Select label="Room" value={roomId} onChange={(e) => { setRoomId(String(e.target.value)); setPage(1); }}>
                <MenuItem value="">All rooms</MenuItem>
                {roomOptions.map((r: any) => <MenuItem key={r.id} value={r.id}>{r.roomName}{r.roomNumber ? ` (${r.roomNumber})` : ''}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControl size="small"><InputLabel>Status</InputLabel>
              <Select label="Status" value={status} onChange={(e) => { setStatus(String(e.target.value)); setPage(1); }}>
                <MenuItem value="">All statuses</MenuItem>
                <MenuItem value="PENDING">Pending review</MenuItem>
                <MenuItem value="UNDER_REVIEW">Under review</MenuItem>
                <MenuItem value="RESOLVED">Resolved</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </Box>

        {error ? <Alert severity="error" sx={{ m: 2 }}>{error}</Alert> : null}

        <TableContainer sx={{ maxWidth: '100%', overflowX: 'auto' }}>
          <Table size="small" sx={{ minWidth: 980 }}>
            <TableHead>
              <TableRow sx={{ bgcolor: '#f8fafc' }}>
                {['Student', 'Admission No.', 'Room', 'Reported Issue', 'Reported By', 'Date', 'Status', ''].map((h) => (
                  <TableCell key={h} sx={{ fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.03em', color: '#334155', whiteSpace: 'nowrap', py: 1.5 }}>{h}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={8} sx={{ py: 8, textAlign: 'center' }}><CircularProgress size={28} /></TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={8} sx={{ py: 8, textAlign: 'center', color: '#64748b' }}>No reported issues found for the selected filters.</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.id} hover sx={{ '&:last-child td': { borderBottom: 0 }, cursor: 'pointer' }} onClick={() => setDetail(r)}>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600, fontSize: '0.85rem', color: '#0f172a' }}>{r.studentName}</Typography>
                    <Typography sx={{ fontSize: '0.74rem', color: '#64748b' }}>{r.className || '—'}{r.listCode ? ` · ${r.listCode}` : ''}</Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap', color: '#334155' }}>{r.studentCode || '—'}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{r.roomName || '—'}{r.roomNumber ? ` (${r.roomNumber})` : ''}</TableCell>
                  <TableCell sx={{ maxWidth: 320 }}>
                    <Typography sx={{ fontSize: '0.82rem', color: '#334155', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {r.issueDescription}
                    </Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography sx={{ fontSize: '0.8rem', color: '#475569' }}>{r.reportedByName || '—'}</Typography>
                    {r.reportedByRole ? <Typography sx={{ fontSize: '0.7rem', color: '#94a3b8', textTransform: 'capitalize' }}>{r.reportedByRole.replace(/_/g, ' ')}</Typography> : null}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography sx={{ fontSize: '0.8rem', color: '#475569' }}>{fmtDate(r.examDate)}</Typography>
                    <Typography sx={{ fontSize: '0.72rem', color: '#94a3b8' }}>{r.sessionName || r.session} · {fmtDateTime(r.reportedAt)}</Typography>
                  </TableCell>
                  <TableCell>{statusChip(r.status)}</TableCell>
                  <TableCell sx={{ textAlign: 'right' }}>
                    <Button size="small" startIcon={<VisibilityOutlinedIcon />} sx={{ textTransform: 'none', fontWeight: 700 }} onClick={(e) => { e.stopPropagation(); setDetail(r); }}>View</Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }} justifyContent="space-between" sx={{ p: 2, borderTop: '1px solid #e2e8f0' }}>
          <Typography sx={{ fontSize: '0.82rem', color: '#64748b' }}>
            Showing {rows.length ? (pagination.page - 1) * pagination.limit + 1 : 0}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} reported issues
          </Typography>
          <Pagination page={pagination.page} count={pagination.pages} onChange={(_, p) => setPage(p)} color="primary" shape="rounded" size="small" sx={{ '& .Mui-selected': { bgcolor: `${NAVY} !important`, color: '#fff' } }} />
        </Stack>
      </Paper>

      <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="sm" PaperProps={{ sx: { borderRadius: 3, m: 1.5 } }}>
        <DialogTitle sx={{ fontWeight: 800, color: NAVY, pr: 6 }}>
          Reported Issue Details
          <IconButton onClick={() => setDetail(null)} sx={{ position: 'absolute', right: 8, top: 8 }} aria-label="Close"><CloseIcon /></IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {detail ? (
            <Stack spacing={1.75}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Student</Typography>
                  <Typography sx={{ fontWeight: 700, color: '#0f172a' }}>{detail.studentName}</Typography>
                  <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>{detail.studentCode || 'No admission no.'}{detail.className ? ` · ${detail.className}` : ''}</Typography>
                </Box>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Examination</Typography>
                  <Typography sx={{ fontWeight: 600, color: '#0f172a' }}>{fmtDate(detail.examDate)} · {detail.sessionName || detail.session}</Typography>
                  <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>Room {detail.roomName || '—'}{detail.listCode ? ` · ${detail.listCode}` : ''}</Typography>
                </Box>
              </Stack>
              <Box>
                <Typography sx={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', mb: 0.5 }}>Reported Issue</Typography>
                <Paper variant="outlined" sx={{ p: 1.5, bgcolor: '#fdf4ff', borderColor: '#f5d0fe', borderRadius: 2 }}>
                  <Typography sx={{ fontSize: '0.88rem', color: '#334155', whiteSpace: 'pre-wrap' }}>{detail.issueDescription}</Typography>
                </Paper>
              </Box>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Reported By</Typography>
                  <Typography sx={{ fontWeight: 600, color: '#0f172a' }}>{detail.reportedByName || '—'}</Typography>
                  <Typography sx={{ fontSize: '0.76rem', color: '#64748b', textTransform: 'capitalize' }}>{detail.reportedByRole ? detail.reportedByRole.replace(/_/g, ' ') : 'Invigilator'}</Typography>
                </Box>
                <Box sx={{ flex: 1 }}>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase' }}>Reported At</Typography>
                  <Typography sx={{ fontWeight: 600, color: '#0f172a' }}>{fmtDateTime(detail.reportedAt)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 700, textTransform: 'uppercase', mb: 0.5 }}>Status</Typography>
                  {statusChip(detail.status)}
                </Box>
              </Stack>
              <Alert severity="info" sx={{ borderRadius: 2 }}>
                Reported issues are retained for audit. Reviewing an issue does not alter the student's attendance status or marks.
              </Alert>
            </Stack>
          ) : null}
        </DialogContent>
        <DialogActions sx={{ px: 2.5, py: 1.5 }}>
          <Button onClick={() => setDetail(null)} sx={{ textTransform: 'none' }}>Close</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
