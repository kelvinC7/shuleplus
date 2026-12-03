import assert from 'node:assert/strict';
import { calculateStaffingCapacity } from './examination-invigilator-capacity';

const staffing = [
  { date: '2026-12-04', start: 480, end: 600, roomName: 'Room A', count: 1 },
  { date: '2026-12-04', start: 480, end: 600, roomName: 'Room B', count: 1 },
  { date: '2026-12-04', start: 840, end: 960, roomName: 'Room C', count: 1 },
];

const capacity = calculateStaffingCapacity(
  staffing,
  [{ date: '2026-12-04', start: 480, end: 600, teacherUserId: 'teacher-1' }],
  ['teacher-1', 'teacher-2'],
);

assert.equal(capacity.peakRequired, 2);
assert.equal(capacity.peakShortfall, 1);
assert.deepEqual(capacity.limitingWindow, {
  date: '2026-12-04',
  time: '08:00',
  required: 2,
  available: 1,
  busy: 1,
  rooms: ['Room A', 'Room B'],
});

const enoughCapacity = calculateStaffingCapacity(staffing, [], ['teacher-1', 'teacher-2']);
assert.equal(enoughCapacity.peakShortfall, 0);
assert.equal(enoughCapacity.limitingWindow?.available, 2);
