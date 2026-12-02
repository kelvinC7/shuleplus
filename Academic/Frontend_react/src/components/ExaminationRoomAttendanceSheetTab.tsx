// @ts-nocheck - MUI9 Stack/TextField overload typing; runtime-correct
import { useEffect, useMemo, useState } from 'react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import { getExaminationAttendanceOverview, type ExaminationAttendanceOverview } from '@/services/api';

const NAVY = '#000435';

function toDateKey(value?: string | null) {
  if (!value) return '';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : String(value).slice(0, 10);
}

function fmtDate(value?: string | null) {
  const k = toDateKey(value);
  if (!k) return '—';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function shortDate(value?: string | null) {
  const k = toDateKey(value);
  if (!k) return '—';
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1).toLocaleDateString(undefined, { day: '2-digit', month: 'short' });
}

function sessionShort(name?: string | null) {
  const n = String(name || '').trim();
  const m = /^(morning|afternoon|evening)\s*session\s*(\d+)$/i.exec(n);
  if (m) return `${m[1][0].toUpperCase()}${m[2]}`;
  if (/^morning/i.test(n)) return 'M';
  if (/^afternoon/i.test(n)) return 'A';
  if (/^evening/i.test(n)) return 'E';
  return n.slice(0, 4) || 'S';
}

export default function ExaminationRoomAttendanceSheetTab({ examinationListId, roomId }: { examinationListId: string; roomId: string }) {
  const [data, setData] = useState<ExaminationAttendanceOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true); setError('');
      try {
        const res = await getExaminationAttendanceOverview({ examinationListId });
        if (!cancelled) setData(res);
      } catch (e: any) {
        if (!cancelled) { setError(e?.response?.data?.message || e?.message || 'Failed to load attendance sheet'); setData(null); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [examinationListId]);

  const list = data?.list;
  const room = data?.filters?.rooms?.find((r) => r.id === roomId);
  const columns = data?.register?.columns || data?.columns || [];

  const students = useMemo(() => {
    const rows = (data?.register?.students || []).filter((s) => s.roomId === roomId);
    return [...rows].sort((a, b) =>
      String(a.className || '').localeCompare(String(b.className || ''), undefined, { numeric: true, sensitivity: 'base' }) ||
      String(a.studentName || '').localeCompare(String(b.studentName || '')),
    );
  }, [data, roomId]);

  function buildDoc() {
    const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 22;

    doc.setFillColor(0, 4, 53);
    doc.rect(0, 0, pageWidth, 72, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Examination Attendance Sheet', margin, 27);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.text(
      [list?.examinationName, list?.listCode, list?.academicYear, list?.term].filter(Boolean).join('  •  '),
      margin, 43,
    );
    doc.text(
      [
        room?.roomName ? `Room: ${room.roomName}${room.roomNumber ? ` (${room.roomNumber})` : ''}` : '',
        columns.length ? `${columns.length} sessions` : '',
        students.length ? `${students.length} students` : '',
      ].filter(Boolean).join('  •  '),
      margin, 56,
    );
    doc.text(new Date().toLocaleDateString(), pageWidth - margin, 56, { align: 'right' });

    const fontSize = Math.max(4.4, Math.min(7.2, 8.2 - columns.length * 0.12));
    const head = [[
      '#', 'Student', 'Code', 'Class',
      ...columns.map((c) => `${shortDate(c.date)}\n${sessionShort(c.sessionName)}`),
      'Remarks',
    ]];
    const body = students.map((s, i) => [
      i + 1,
      s.studentName,
      s.studentCode || '—',
      s.className || '—',
      ...columns.map(() => ''),
      '',
    ]);

    autoTable(doc, {
      startY: 82,
      head,
      body,
      theme: 'grid',
      styles: { fontSize, cellPadding: 2.4, valign: 'middle', overflow: 'linebreak', textColor: [30, 41, 59], minCellHeight: 18 },
      headStyles: { fillColor: [0, 4, 53], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', fontSize },
      columnStyles: { 0: { cellWidth: 16 }, 1: { cellWidth: 92 }, 2: { cellWidth: 48 }, 3: { cellWidth: 54 }, [4 + columns.length]: { cellWidth: 78 } },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      margin: { left: margin, right: margin, bottom: 48 },
      didDrawCell: (d: any) => {
        if (d.section !== 'body') return;
        if (d.column.index < 4 || d.column.index >= 4 + columns.length) return;
        const size = Math.max(4, Math.min(7.5, d.cell.height - 7, d.cell.width - 7));
        const x = d.cell.x + (d.cell.width - size) / 2;
        const y = d.cell.y + (d.cell.height - size) / 2;
        doc.setDrawColor(71, 85, 105);
        doc.setLineWidth(0.55);
        doc.rect(x, y, size, size);
      },
      didDrawPage: (d: any) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text('Shule+ Academic — Examination Attendance Sheet', margin, pageHeight - 14);
        doc.text(`Page ${d.pageNumber}`, pageWidth - margin, pageHeight - 14, { align: 'right' });
      },
    });

    const pageHeight = doc.internal.pageSize.getHeight();
    let y = ((doc as any).lastAutoTable?.finalY || 120) + 28;
    if (y > pageHeight - 58) { doc.addPage(); y = 58; }
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(8.5);
    doc.text('Invigilator Name & Signature: ______________________________', margin, y);
    doc.text('Examination Officer: ______________________________', pageWidth / 2 + 10, y);
    doc.text('Date: ________________', pageWidth - margin - 118, y);
    return doc;
  }

  function download() {
    if (!students.length) return;
    const doc = buildDoc();
    const safe = [room?.roomName || 'room', list?.listCode, list?.academicYear, list?.term].filter(Boolean).join('-').replace(/[^a-z0-9_-]+/gi, '_');
    doc.save(`examination-attendance-sheet-${safe || 'room'}.pdf`);
  }

  function print() {
    if (!students.length) return;
    const doc = buildDoc();
    doc.autoPrint();
    const url = doc.output('bloburl');
    const win = window.open(url as any, '_blank');
    if (!win) doc.save('examination-attendance-sheet.pdf');
  }

  if (loading) return <Box sx={{ py: 6, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>;
  if (error) return <Alert severity="error">{error}</Alert>;
  if (!data) return null;

  return (
    <Stack spacing={1.5}>
      <Paper elevation={0} sx={{ p: 1.75, border: '1px solid #e2e8f0', borderRadius: 2.5, bgcolor: '#f8fafc' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.25} justifyContent="space-between" alignItems={{ md: 'center' }}>
          <Stack direction="row" spacing={1.25} alignItems="center">
            <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: '#eef2ff', color: NAVY, display: 'grid', placeItems: 'center' }}>
              <EventNoteOutlinedIcon />
            </Box>
            <Box>
              <Typography sx={{ fontWeight: 800, color: NAVY }}>Blank Attendance Sheet</Typography>
              <Typography sx={{ fontSize: '0.8rem', color: '#64748b' }}>
                {room ? `${room.roomName}${room.roomNumber ? ` (${room.roomNumber})` : ''}` : 'Room'} · {columns.length} sessions · {students.length} students. Tick each session, then sign.
              </Typography>
            </Box>
          </Stack>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button size="small" variant="outlined" startIcon={<PrintOutlinedIcon />} onClick={print} disabled={!students.length} sx={{ textTransform: 'none', fontWeight: 700, bgcolor: '#fff', borderRadius: 1.5 }}>Print</Button>
            <Button size="small" variant="contained" startIcon={<DownloadOutlinedIcon />} onClick={download} disabled={!students.length} sx={{ textTransform: 'none', fontWeight: 700, bgcolor: NAVY, borderRadius: 1.5, '&:hover': { bgcolor: '#001f5c' } }}>Download PDF</Button>
          </Stack>
        </Stack>
      </Paper>

      {!students.length ? (
        <Alert severity="info">No students are allocated to this room, so there is nothing to print.</Alert>
      ) : (
        <Paper elevation={0} sx={{ border: '1px solid #e2e8f0', borderRadius: 2.5, overflow: 'hidden', bgcolor: '#fff' }}>
          <Box sx={{ px: 2, py: 1.25, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc' }}>
            <Typography sx={{ fontWeight: 800, color: NAVY, fontSize: '0.92rem' }}>Preview</Typography>
            <Typography sx={{ fontSize: '0.74rem', color: '#64748b' }}>Each ☐ is one date/session. The download/print version adds signature lines.</Typography>
          </Box>
          <TableContainer sx={{ maxHeight: 560 }}>
            <Table size="small" sx={{ minWidth: Math.max(760, 420 + columns.length * 78) }}>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', color: '#475569', bgcolor: '#f8fafc', position: 'sticky', left: 0, zIndex: 3 }}>Student</TableCell>
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', color: '#475569', bgcolor: '#f8fafc' }}>Class</TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.key} align="center" sx={{ fontWeight: 800, fontSize: '0.62rem', color: '#475569', bgcolor: '#f8fafc', whiteSpace: 'nowrap' }}>
                      {shortDate(c.date)}
                      <br />
                      <span style={{ color: '#94a3b8', fontWeight: 600 }}>{c.sessionName}</span>
                    </TableCell>
                  ))}
                  <TableCell sx={{ fontWeight: 800, fontSize: '0.68rem', textTransform: 'uppercase', color: '#475569', bgcolor: '#f8fafc' }}>Remarks</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {students.map((s, i) => (
                  <TableRow key={s.id} hover>
                    <TableCell sx={{ position: 'sticky', left: 0, bgcolor: '#fff', zIndex: 1, whiteSpace: 'nowrap', minWidth: 200 }}>
                      <Typography sx={{ fontWeight: 700, fontSize: '0.78rem', color: NAVY }}>{i + 1}. {s.studentName}</Typography>
                      <Typography sx={{ fontSize: '0.66rem', color: '#94a3b8' }}>{s.studentCode || '—'}</Typography>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap', fontSize: '0.76rem' }}>{s.className || '—'}</TableCell>
                    {columns.map((c) => (
                      <TableCell key={c.key} align="center" sx={{ fontSize: '1rem', color: '#475569' }}>☐</TableCell>
                    ))}
                    <TableCell sx={{ minWidth: 96 }} />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Paper>
      )}
    </Stack>
  );
}
