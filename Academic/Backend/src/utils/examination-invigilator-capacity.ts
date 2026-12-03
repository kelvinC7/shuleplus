export type StaffingInterval = {
  date: string;
  start: number;
  end: number;
  roomName: string;
  count: number;
};

export type BusyTeacherInterval = {
  date: string;
  start: number;
  end: number;
  teacherUserId: string;
};

export function calculateStaffingCapacity(
  staffingIntervals: StaffingInterval[],
  busyIntervals: BusyTeacherInterval[],
  selectedTeacherIds: string[],
) {
  const selectedTeachers = new Set(selectedTeacherIds);
  const dates = new Set(staffingIntervals.map((interval) => interval.date));
  let peakRequired = 0;
  let peakShortfall = 0;
  let limitingWindow: {
    date: string;
    time: string;
    required: number;
    available: number;
    busy: number;
    rooms: string[];
  } | null = null;

  for (const date of dates) {
    const dateStaffing = staffingIntervals.filter((interval) => interval.date === date);
    const dateBusy = busyIntervals.filter((interval) => interval.date === date);
    const times = [...new Set([
      ...dateStaffing.flatMap((interval) => [interval.start, interval.end]),
      ...dateBusy.flatMap((interval) => [interval.start, interval.end]),
    ])].sort((a, b) => a - b);

    for (const time of times) {
      const activeStaffing = dateStaffing.filter((interval) => interval.start <= time && time < interval.end);
      if (!activeStaffing.length) continue;

      const required = activeStaffing.reduce((total, interval) => total + interval.count, 0);
      const busyTeachers = new Set(
        dateBusy
          .filter((interval) => interval.start <= time && time < interval.end)
          .map((interval) => interval.teacherUserId)
          .filter((teacherId) => selectedTeachers.has(teacherId)),
      );
      const available = Math.max(0, selectedTeachers.size - busyTeachers.size);
      const shortfall = Math.max(0, required - available);
      peakRequired = Math.max(peakRequired, required);

      if (
        !limitingWindow ||
        shortfall > peakShortfall ||
        (shortfall === peakShortfall && required > limitingWindow.required)
      ) {
        peakShortfall = shortfall;
        limitingWindow = {
          date,
          time: `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(time % 60).padStart(2, '0')}`,
          required,
          available,
          busy: busyTeachers.size,
          rooms: [...new Set(activeStaffing.map((interval) => interval.roomName))].sort(),
        };
      }
    }
  }

  return {
    selectedTeachers: selectedTeachers.size,
    peakRequired,
    peakShortfall,
    limitingWindow,
  };
}
