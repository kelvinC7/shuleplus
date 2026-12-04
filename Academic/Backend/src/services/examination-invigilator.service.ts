import { randomBytes } from 'crypto';
import { prisma } from '../config/database';
import { AppError } from '../middleware/error.middleware';
import { fetchIamOrgUsers } from '../clients/iam.client';
import { calculateStaffingCapacity } from '../utils/examination-invigilator-capacity';

type ManualRoomConfig = {
  roomId: string;
  defaultCount?: number;
  sessions?: Record<string, number>; // key: `${date}|${session}` -> count
};

function toDateKey(value: Date | string) {
  if (typeof value === 'string') {
    const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const d = new Date(value);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function kigaliNowParts(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kigali',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return {
    dateKey: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(hour) * 60 + Number(get('minute')),
  };
}

function atNoonUtc(value: string) {
  return new Date(`${toDateKey(value)}T12:00:00.000Z`);
}

function parseMins(t?: string | null) {
  if (!t) return null;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(t.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

function sessionCodeOf(slot: any) {
  return String(slot?.sessionCode || slot?.session || 'MORNING');
}

function sessionNameOf(slot: any) {
  return String(slot?.sessionName || (slot?.session === 'AFTERNOON' ? 'Afternoon' : 'Morning'));
}

function sessionKey(date: string | Date, sessionCode: string) {
  return `${toDateKey(date)}|${sessionCode}`;
}

function normNameValue(value: any) {
  return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function baseNameValue(value: any) {
  return normNameValue(value).replace(/\s+[a-z]$/i, '').trim();
}

/** Last-resort key that ignores spacing, hyphens, slashes and dots. */
function compactNameValue(value: any) {
  return normNameValue(value).replace(/[^a-z0-9]+/g, '');
}

/**
 * Keys under which a class timetable can be stored. Real class ids often
 * differ from the synthetic ids used by exam planning, so name keys matter.
 */
function slotMapKeys(classId?: string | null, className?: string | null) {
  const n = normNameValue(className);
  const b = baseNameValue(className);
  const c = compactNameValue(className);
  const cb = compactNameValue(b);
  return [
    String(classId || ''),
    n ? `name:${n}` : '',
    b && b !== n ? `base:${b}` : '',
    b && b !== n ? `name:${b}` : '',
    c ? `key:${c}` : '',
    cb && cb !== c ? `keybase:${cb}` : '',
    cb && cb !== c ? `key:${cb}` : '',
  ].filter(Boolean);
}

/**
 * Resolve a class timetable by id first, then by exact/base/compact class
 * name. An empty timetable record (a class created without slots) must not
 * shadow a valid timetable stored under the same class name.
 */
function pickSlotMap(
  maps: Map<string, Map<string, any>>,
  classId?: string | null,
  className?: string | null,
) {
  let empty: Map<string, any> | undefined;
  for (const key of slotMapKeys(classId, className)) {
    const map = maps.get(key);
    if (map && map.size) return map;
    if (map && !empty) empty = map;
  }
  return empty;
}

/**
 * Slots for one allocated class. If the class has no timetable of its own, the
 * examination list's timetable is used only when it describes this same class.
 * Other classes in the room must not inherit an unrelated list timetable,
 * because that inflates demand and can leave genuinely examined rooms without
 * an invigilator.
 */
function ownClassSlots(
  map: Map<string, any> | undefined,
  listSlots: any[],
  classId?: string | null,
  className?: string | null,
  listClassId?: string | null,
  listClassName?: string | null,
) {
  if (map && map.size) return [...map.values()];
  const sameClass =
    (!!listClassId && !!classId && String(classId) === String(listClassId)) ||
    (!!listClassName && !!className && compactNameValue(className) === compactNameValue(listClassName));
  return sameClass ? listSlots : [];
}

/**
 * Timetables for different classes can use different session codes (and even
 * slightly different times) for the same physical period. A room still only
 * needs one invigilator for an overlapping window, so requirements are grouped
 * by room + date + overlapping time instead of by session code.
 */
function groupOverlappingWindows<T>(
  items: T[],
  roomIdOf: (item: T) => string,
  dateOf: (item: T) => string,
  startOf: (item: T) => string | null | undefined,
  endOf: (item: T) => string | null | undefined,
): T[][] {
  const byKey = new Map<string, T[]>();
  for (const item of items) {
    const key = `${roomIdOf(item)}|${dateOf(item)}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(item);
  }
  const groups: T[][] = [];
  for (const list of byKey.values()) {
    list.sort((a, b) => (parseMins(startOf(a)) ?? 0) - (parseMins(startOf(b)) ?? 0));
    let current: T[] = [];
    let currentEnd: number | null = null;
    for (const item of list) {
      const start = parseMins(startOf(item));
      const end = parseMins(endOf(item));
      const overlaps = current.length > 0 && start != null && currentEnd != null && start < currentEnd;
      if (current.length && !overlaps) {
        groups.push(current);
        current = [];
        currentEnd = null;
      }
      current.push(item);
      if (end != null) currentEnd = currentEnd == null ? end : Math.max(currentEnd, end);
    }
    if (current.length) groups.push(current);
  }
  return groups;
}

function minsToTime(mins: number | null) {
  if (mins == null) return '';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function slotWindowKey(record: any) {
  const date = toDateKey(record?.examDate || record?.date || '');
  const start = parseMins(record?.startTime);
  const end = parseMins(record?.endTime);
  if (date && start != null && end != null) return `${date}|${start}-${end}`;
  return `${date}|${sessionCodeOf(record)}`;
}

/**
 * A session is considered completed once its end time has passed in Kigali
 * (Africa/Kigali). Completed sessions keep their existing assignments and are
 * not re-shuffled during regeneration.
 */
function isSessionEnded(record: any) {
  const dateKey = toDateKey(record?.examDate || record?.date || '');
  if (!dateKey) return false;
  const now = kigaliNowParts();
  if (dateKey < now.dateKey) return true;
  if (dateKey > now.dateKey) return false;
  const start = parseMins(record?.startTime);
  const configuredEnd = parseMins(record?.endTime);
  const end = configuredEnd ?? (start != null ? start + 120 : (record?.session === 'AFTERNOON' ? 16 * 60 : 10 * 60));
  return now.minutes >= end;
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function findSessionSlot(slots: any[], date: string, session?: 'MORNING' | 'AFTERNOON', sessionCode?: string) {
  const daySlots = slots.filter((slot) => toDateKey(slot.examDate) === date);
  if (sessionCode) return daySlots.find((slot) => sessionCodeOf(slot) === sessionCode) || null;
  const matches = daySlots.filter((slot) => slot.session === session);
  if (matches.length > 1) throw new AppError(400, 'sessionCode is required when multiple sessions share this period');
  return matches[0] || null;
}

function resolveSessionContext(
  list: any,
  examDate: string,
  requestedSession?: 'MORNING' | 'AFTERNOON',
  requestedSessionCode?: string,
) {
  const dateKey = toDateKey(examDate);
  const timetableSlots = list?.examinationTimetable?.slots || [];
  const slot = findSessionSlot(timetableSlots, dateKey, requestedSession, requestedSessionCode);
  if (requestedSessionCode && timetableSlots.some((item: any) => toDateKey(item.examDate) === dateKey) && !slot) {
    throw new AppError(404, 'Examination session not found');
  }
  const sessionCode = requestedSessionCode || (slot ? sessionCodeOf(slot) : requestedSession);
  const session = slot?.session || requestedSession;
  if (!session || !sessionCode) throw new AppError(404, 'Examination session not found');
  const sessionName = slot ? sessionNameOf(slot) : session === 'MORNING' ? 'Morning' : 'Afternoon';
  const startTime = slot?.startTime || (session === 'MORNING' ? '08:00' : '14:00');
  const endTime = slot?.endTime || (session === 'MORNING' ? '10:00' : '16:00');
  return { dateKey, slot, session, sessionCode, sessionName, startTime, endTime };
}

async function getTeachers(organizationId: string) {
  const users = await fetchIamOrgUsers(organizationId).catch(() => [] as any[]);
  return (Array.isArray(users) ? users : [])
    .filter((u: any) => String(u.status || 'ACTIVE').toUpperCase() !== 'SUSPENDED')
    .map((u: any) => {
      const name = u.name || [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.email || u.id;
      const roles = Array.isArray(u.roles) ? u.roles : [];
      const modules = Array.isArray(u.modules) ? u.modules : [];
      const isTeacher = roles.some((r: string) => /teacher|tutor|invigilator/i.test(r)) || modules.some((m: string) => /teacher|ticha|academic/i.test(m));
      return {
        id: u.id,
        name,
        email: u.email || null,
        roles,
        modules,
        isTeacher,
        active: String(u.status || 'ACTIVE').toUpperCase() === 'ACTIVE',
      };
    });
}

async function loadExamAndList(organizationId: string, examinationListId: string) {
  const list = await prisma.examinationList.findFirst({
    where: { id: examinationListId, organizationId },
    include: {
      rooms: { orderBy: { sortOrder: 'asc' }, include: { allocations: { select: { classId: true, className: true, studentId: true } } } },
      examinationTimetable: { include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } } },
      examinationType: true,
    },
  });
  if (!list) throw new AppError(404, 'Examination list not found');
  return list;
}

function deriveSessions(list: any) {
  const slots = list.examinationTimetable?.slots || [];
  if (slots.length) {
    return slots.map((s: any) => ({
      examDate: toDateKey(s.examDate),
      session: s.session as 'MORNING' | 'AFTERNOON',
      sessionCode: sessionCodeOf(s),
      sessionName: sessionNameOf(s),
      startTime: s.startTime || (s.session === 'MORNING' ? '08:00' : '14:00'),
      endTime: s.endTime || (s.session === 'MORNING' ? '10:00' : '16:00'),
      courseName: s.courseName || null,
    }));
  }
  // fallback: derive from list dates as single day morning+afternoon
  const start = list.startDate || list.examinationTimetable?.startDate || new Date();
  const day = toDateKey(start);
  return [
    { examDate: day, session: 'MORNING' as const, sessionCode: 'MORNING', sessionName: 'Morning', startTime: '08:00', endTime: '10:00', courseName: null },
    { examDate: day, session: 'AFTERNOON' as const, sessionCode: 'AFTERNOON', sessionName: 'Afternoon', startTime: '14:00', endTime: '16:00', courseName: null },
  ];
}

export class ExaminationInvigilatorService {
  async context(organizationId: string, params: { examinationListId?: string; examinationTypeId?: string; includeTeachers?: boolean }) {
    const [lists, teachers, examinationTypes, typeTimetables] = await Promise.all([
      prisma.examinationList.findMany({
        where: { organizationId, ...(params.examinationTypeId ? { examinationTypeId: params.examinationTypeId } : {}) },
        include: {
          examinationTimetable: { select: { id: true, examinationCode: true, name: true, className: true, examinationTypeId: true, startDate: true, endDate: true } },
          examinationType: { select: { id: true, name: true } },
          rooms: { select: { id: true, roomName: true, roomNumber: true, capacity: true } },
          _count: { select: { allocations: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      params.includeTeachers === false ? Promise.resolve([] as any[]) : getTeachers(organizationId),
      prisma.examinationType.findMany({ where: { organizationId }, orderBy: [{ academicYear: 'desc' }, { term: 'asc' }, { name: 'asc' }] }).catch(() => []),
      params.examinationTypeId
        ? prisma.classExaminationTimetable.findMany({
            where: { organizationId, examinationTypeId: params.examinationTypeId },
            include: { slots: { select: { id: true, examDate: true, session: true, sessionCode: true, sessionName: true, startTime: true, endTime: true, courseName: true } , orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } },
            orderBy: [{ className: 'asc' }],
          }).catch(() => [])
        : Promise.resolve([]),
    ]);

    let selected: any = null;
    if (params.examinationListId) {
      const list = await loadExamAndList(organizationId, params.examinationListId);
      const assignments = await prisma.examinationInvigilatorAssignment.findMany({
        where: { organizationId, examinationListId: list.id },
        orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }, { roomName: 'asc' }, { teacherName: 'asc' }],
      });

      // Compute required room-slots based on timetable slots for classes allocated in each room
      const typeId = list.examinationTypeId || list.examinationTimetable?.examinationTypeId || null;
      const ttWhere: any = { organizationId };
      if (typeId) ttWhere.examinationTypeId = typeId;
      else if (list.examinationTimetableId) ttWhere.id = list.examinationTimetableId;
      else ttWhere.id = '__none__';
      let scopeTT = await prisma.classExaminationTimetable.findMany({ where: ttWhere, include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } } });
      if (list.examinationTimetableId && !scopeTT.some((t) => t.id === list.examinationTimetableId)) {
        const own = await prisma.classExaminationTimetable.findFirst({ where: { id: list.examinationTimetableId, organizationId }, include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } } });
        if (own) scopeTT = [own, ...scopeTT];
      }
      const normName = (v: any) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const baseName = (v: any) => normName(v).replace(/\s+[a-z]$/i, '').trim();
      const buildSlotMap = (tts: any[]) => {
        const m = new Map<string, Map<string, any>>();
        for (const tt of tts) {
          const n = normName(tt.className); const b = baseName(tt.className); const c = compactNameValue(tt.className); const cb = compactNameValue(b);
          const keys = [tt.classId, `name:${n}`, b && b !== n ? `base:${b}` : null, b && b !== n ? `name:${b}` : null, c ? `key:${c}` : null, cb && cb !== c ? `keybase:${cb}` : null, cb && cb !== c ? `key:${cb}` : null].filter(Boolean) as string[];
          for (const k of keys) { if (!m.has(k)) m.set(k, new Map()); const cm = m.get(k)!; for (const sl of (tt.slots || [])) { const sk = sessionKey(sl.examDate, sessionCodeOf(sl)); if (!cm.has(sk)) cm.set(sk, sl); } }
        }
        return m;
      };
      let cMap = buildSlotMap(scopeTT);
      const allAllocClassIds = [...new Set((list.rooms as any[]).flatMap((r: any) => ((r.allocations || []) as any[]).map((a) => a.classId).filter(Boolean)))];
      const missingOrEmpty = allAllocClassIds.filter((cid) => { const m = cMap.get(cid); return !m || m.size === 0; });
      if (missingOrEmpty.length) {
        const extra = await prisma.classExaminationTimetable.findMany({ where: { organizationId, classId: { in: missingOrEmpty }, ...(typeId ? { OR: [{ examinationTypeId: typeId }, { examinationTypeId: null }] } : {}) }, include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } } });
        if (extra.length) { scopeTT = [...scopeTT, ...extra]; cMap = buildSlotMap(scopeTT); }
        const still = missingOrEmpty.filter((cid) => { const m = cMap.get(cid); return !m || m.size === 0; });
        if (still.length) { const extra2 = await prisma.classExaminationTimetable.findMany({ where: { organizationId, classId: { in: still } }, include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } }, orderBy: { updatedAt: 'desc' } }); if (extra2.length) { scopeTT = [...scopeTT, ...extra2]; cMap = buildSlotMap(scopeTT); } }
      }
      if (typeId) {
        const withSlots = await prisma.classExaminationTimetable.findMany({ where: { organizationId, examinationTypeId: typeId, slots: { some: {} } }, include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } } });
        if (withSlots.length) { scopeTT = [...scopeTT, ...withSlots]; cMap = buildSlotMap(scopeTT); }
      }

      const rawSlots: Array<{ examDate: string; session: 'MORNING' | 'AFTERNOON'; sessionCode: string; sessionName: string; startTime: string; endTime: string; roomId: string; roomName: string; roomNumber?: string | null; classNames: string[] }> = [];
      const seenReq = new Set<string>();
      const listSlots = (list.examinationTimetable?.slots || []) as any[];
      const classesWithoutTimetable = new Set<string>();
      const roomsUsingListTimetable = new Set<string>();
      for (const r of list.rooms as any[]) {
        const allocClassIds = [...new Set(((r.allocations || []) as any[]).map((a) => a.classId).filter(Boolean))];
        const classIds = allocClassIds.length ? allocClassIds : (list.examinationTimetable?.classId ? [list.examinationTimetable.classId] : []);
        const perClass = classIds.map((classId) => {
          const alloc = ((r.allocations || []) as any[]).find((a) => a.classId === classId);
          const className = String(alloc?.className || scopeTT.find((t) => t.classId === classId)?.className || classId);
          const sm = pickSlotMap(cMap, classId, alloc?.className);
          const own = sm && sm.size ? [...sm.values()] : [];
          const listClassSlots = own.length
            ? []
            : ownClassSlots(undefined, listSlots, classId, alloc?.className, list.examinationTimetable?.classId, list.examinationTimetable?.className);
          const slots = own.length ? own : listClassSlots;
          const usingListTimetable = !own.length && slots.length > 0;
          if (!own.length) classesWithoutTimetable.add(className);
          if (usingListTimetable) roomsUsingListTimetable.add(r.roomName);
          return { classId, className, slots, own: own.length > 0, usingListTimetable };
        });
        // Only when none of the allocated classes has a timetable do we cover
        // the room from the examination list's timetable. If one class has an
        // exam, its own timetable drives the requirement; unrelated classes
        // must not inflate demand and starve other rooms.
        if (!perClass.some((c) => c.own) && listSlots.length) {
          for (const c of perClass) {
            if (!c.slots.length) {
              c.slots = listSlots;
              c.usingListTimetable = true;
            }
          }
          roomsUsingListTimetable.add(r.roomName);
        }
        for (const c of perClass) {
          if (!c.slots.length) continue;
          for (const sl of c.slots) {
            const key = sessionKey(sl.examDate, sessionCodeOf(sl));
            const rk = `${r.id}|${key}|${sl.startTime || ''}|${sl.endTime || ''}`;
            if (seenReq.has(rk)) continue;
            seenReq.add(rk);
            const classNames = perClass
              .filter((other) => other.classId === c.classId || other.slots.some((s2) => sessionKey(s2.examDate, sessionCodeOf(s2)) === key))
              .map((other) => other.className);
            rawSlots.push({
              examDate: toDateKey(sl.examDate),
              session: sl.session as 'MORNING' | 'AFTERNOON',
              sessionCode: sessionCodeOf(sl),
              sessionName: sessionNameOf(sl),
              startTime: sl.startTime || (sl.session === 'MORNING' ? '08:00' : '14:00'),
              endTime: sl.endTime || (sl.session === 'MORNING' ? '10:00' : '16:00'),
              roomId: r.id, roomName: r.roomName, roomNumber: r.roomNumber,
              classNames: [...new Set(classNames)],
            });
          }
        }
      }

      // Merge requirements that describe the same physical room window. Two
      // classes writing in the same room at the same time need one invigilator,
      // not two, even when their timetable session codes differ.
      const requiredSlots = groupOverlappingWindows(
        rawSlots,
        (s) => s.roomId,
        (s) => s.examDate,
        (s) => s.startTime,
        (s) => s.endTime,
      ).map((group) => {
        const primary = group[0];
        const startValues = group.map((s) => parseMins(s.startTime)).filter((v): v is number => v != null);
        const endValues = group.map((s) => parseMins(s.endTime)).filter((v): v is number => v != null);
        return {
          ...primary,
          startTime: startValues.length ? minsToTime(Math.min(...startValues)) : primary.startTime,
          endTime: endValues.length ? minsToTime(Math.max(...endValues)) : primary.endTime,
          sessionCodes: [...new Set(group.map((s) => s.sessionCode))],
          classNames: [...new Set(group.flatMap((s) => s.classNames))].sort(),
        };
      });
      requiredSlots.sort((a,b)=>a.examDate.localeCompare(b.examDate)||a.startTime.localeCompare(b.startTime)||a.roomName.localeCompare(b.roomName));

      const sessions = requiredSlots.length
        ? [...new Map(requiredSlots.map((s) => [`${s.examDate}|${s.startTime}-${s.endTime}`, { examDate: s.examDate, session: s.session, sessionCode: s.sessionCode, sessionName: s.sessionName, startTime: s.startTime, endTime: s.endTime, courseName: null }])).values()]
        : deriveSessions(list);

      const coverage = requiredSlots.map((rs) => {
        const spanStart = parseMins(rs.startTime);
        const spanEnd = parseMins(rs.endTime);
        const roomAssignments = assignments.filter((a: any) => {
          if (a.roomId !== rs.roomId || toDateKey(a.examDate) !== rs.examDate) return false;
          const aStart = parseMins(a.startTime);
          const aEnd = parseMins(a.endTime);
          if (aStart != null && aEnd != null && spanStart != null && spanEnd != null) return aStart < spanEnd && spanStart < aEnd;
          return (rs as any).sessionCodes.includes(sessionCodeOf(a));
        });
        const unique: any[] = [];
        const seenTeachers = new Set<string>();
        for (const a of roomAssignments) {
          if (seenTeachers.has(a.teacherUserId)) continue;
          seenTeachers.add(a.teacherUserId);
          unique.push(a);
        }
        return {
          ...rs,
          required: 1,
          assigned: unique.length,
          completed: isSessionEnded(rs),
          status: unique.length > 0 ? 'COVERED' : 'MISSING',
          invigilators: unique.map((a: any) => ({ id: a.id, teacherUserId: a.teacherUserId, teacherName: a.teacherName })),
        };
      });

      selected = {
        list: {
          id: list.id,
          listCode: list.listCode,
          examinationCode: list.examinationCode || list.examinationTimetable?.examinationCode || null,
          examinationName: list.examinationName || list.examinationTimetable?.name || null,
          examinationTypeId: list.examinationTypeId || list.examinationTimetable?.examinationTypeId || null,
          academicYear: list.academicYear,
          term: list.term,
          startDate: toDateKey(list.startDate || list.examinationTimetable?.startDate || new Date()),
          endDate: toDateKey(list.endDate || list.examinationTimetable?.endDate || new Date()),
        },
        rooms: list.rooms.map((r: any) => ({ id: r.id, roomName: r.roomName, roomNumber: r.roomNumber, capacity: r.capacity })),
        sessions,
        assignments,
        coverage,
        classesWithoutTimetable: [...classesWithoutTimetable].sort(),
        roomsUsingListTimetable: [...roomsUsingListTimetable].sort(),
      };
    }

    return {
      examinationTypes: examinationTypes.map((t: any) => ({ id: t.id, name: t.name, academicYear: t.academicYear, term: t.term })),
      typeTimetables: (typeTimetables as any[]).map((tt: any) => ({
        id: tt.id,
        classId: tt.classId,
        className: tt.className,
        examinationCode: tt.examinationCode,
        startDate: toDateKey(tt.startDate),
        endDate: toDateKey(tt.endDate),
        slots: (tt.slots || []).map((sl: any) => ({ examDate: toDateKey(sl.examDate), session: sl.session, sessionCode: sessionCodeOf(sl), sessionName: sessionNameOf(sl), startTime: sl.startTime, endTime: sl.endTime, courseName: sl.courseName })),
      })),
      lists: lists.map((l: any) => ({
        id: l.id,
        listCode: l.listCode,
        examinationCode: l.examinationCode || l.examinationTimetable?.examinationCode || null,
        examinationName: l.examinationName || l.examinationTimetable?.name || l.name,
        examinationTypeId: l.examinationTypeId || l.examinationTimetable?.examinationTypeId || null,
        examinationTypeName: l.examinationType?.name || null,
        academicYear: l.academicYear,
        term: l.term,
        status: l.status,
        roomCount: l.rooms.length,
        studentCount: l._count.allocations,
      })),
      teachers,
      selected,
    };
  }

  async regenerationContext(organizationId: string, query: {
    examinationTypeId?: string;
    examinationListIds?: string[];
    includeAllTeachers?: boolean;
    selectedTeacherIds?: string[];
    defaultPerRoom?: number;
    mode?: 'AUTO' | 'MANUAL';
    manualRoomCounts?: Record<string, number>;
    ignoreOtherListBookings?: boolean;
  }) {
    const listWhere: any = { organizationId, rooms: { some: {} } };
    const ids = [...new Set((query.examinationListIds || []).filter(Boolean))];
    if (ids.length) {
      listWhere.id = { in: ids };
      if (query.examinationTypeId) {
        listWhere.AND = [{
          OR: [
            { examinationTypeId: query.examinationTypeId },
            { examinationTimetable: { examinationTypeId: query.examinationTypeId } },
          ],
        }];
      }
    } else {
      listWhere.id = '__no_selected_examination_list__';
    }

    const lists = await prisma.examinationList.findMany({
      where: listWhere,
      include: {
        rooms: { orderBy: { sortOrder: 'asc' }, include: { allocations: true } },
        classes: true,
        examinationType: { select: { id: true, name: true } },
        examinationTimetable: { include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } } },
      },
      orderBy: [{ academicYear: 'desc' }, { createdAt: 'desc' }],
    });

    const listIds = lists.map((l) => l.id);
    const shouldLoadAllTeachers = Boolean(lists.length && query.includeAllTeachers && !query.selectedTeacherIds?.length);
    const [allTeachers, prevAssignments, timetables] = await Promise.all([
      shouldLoadAllTeachers ? getTeachers(organizationId) : Promise.resolve([] as any[]),
      listIds.length ? prisma.examinationInvigilatorAssignment.findMany({ where: { organizationId, examinationListId: { in: listIds } }, select: { teacherUserId: true, teacherName: true, teacherEmail: true } }) : Promise.resolve([] as any[]),
      (async () => {
        const classIds = [...new Set(lists.flatMap((l) => [...l.classes.map((c) => c.classId), ...l.rooms.flatMap((r) => r.allocations.map((a) => a.classId))]).filter(Boolean))] as string[];
        const typeIds = [...new Set(lists.flatMap((l) => [l.examinationTypeId, l.examinationTimetable?.examinationTypeId]).filter(Boolean))] as string[];
        if (!typeIds.length && !classIds.length) return [] as any[];
        return prisma.classExaminationTimetable.findMany({
          where: { organizationId, ...(typeIds.length ? { examinationTypeId: { in: typeIds } } : {}), ...(classIds.length ? { classId: { in: classIds } } : {}) },
          include: { slots: true },
        });
      })(),
    ]);

    const prevIds = new Set(prevAssignments.map((a: any) => a.teacherUserId));
    const previouslySelectedTeachersById = new Map<string, any>();
    for (const assignment of prevAssignments as any[]) {
      if (!assignment.teacherUserId || previouslySelectedTeachersById.has(assignment.teacherUserId)) continue;
      previouslySelectedTeachersById.set(assignment.teacherUserId, {
        id: assignment.teacherUserId,
        name: assignment.teacherName || assignment.teacherUserId,
        email: assignment.teacherEmail || null,
        previouslySelected: true,
      });
    }
    const norm = (v: any) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const base = (v: any) => norm(v).replace(/\s+[a-z]$/i, '').trim();
    const slotMaps = new Map<string, Map<string, any>>();
    const put = (k: string, slots: any[]) => { if (!k) return; if (!slotMaps.has(k)) slotMaps.set(k, new Map()); const m = slotMaps.get(k)!; for (const sl of slots || []) { const sk = sessionKey(sl.examDate, sessionCodeOf(sl)); if (!m.has(sk)) m.set(sk, sl); } };
    for (const tt of timetables as any[]) {
      const c = compactNameValue(tt.className); const b = base(tt.className); const cb = compactNameValue(b);
      put(tt.classId, tt.slots || []); put(`name:${norm(tt.className)}`, tt.slots || []);
      if (b && b !== norm(tt.className)) put(`base:${b}`, tt.slots || []);
      if (c) put(`key:${c}`, tt.slots || []);
      if (cb && cb !== c) { put(`keybase:${cb}`, tt.slots || []); put(`key:${cb}`, tt.slots || []); }
    }
    const slotsFor = (classId?: string | null, className?: string | null) => pickSlotMap(slotMaps, classId, className);

    let totalRooms = 0; let totalSessions = 0; let totalDates = new Set<string>();
    const completedSessionKeys = new Set<string>();
    const defaultPerRoom = Math.max(1, Number(query.defaultPerRoom || 1));
    const capacityIntervals: Array<{ date: string; start: number; end: number; roomKey: string; roomName: string; count: number }> = [];
    for (const list of lists) {
      totalRooms += list.rooms.length;
      const listSlots = (list.examinationTimetable?.slots || []) as any[];
      const sessionKeys = new Set<string>();
      for (const room of list.rooms) {
        const allocClasses = new Map<string, string>();
        for (const a of room.allocations as any[]) { const k = a.classId || norm(a.className); if (k && !allocClasses.has(k)) allocClasses.set(k, a.className); }
        if (!allocClasses.size && list.examinationTimetable?.classId) allocClasses.set(list.examinationTimetable.classId, list.examinationTimetable.className || 'Class');
        const perClass = [...allocClasses.entries()].map(([classId, className]) => {
          const map = slotsFor(classId, className);
          const own = map && map.size ? [...map.values()] : [];
          const listClassSlots = own.length
            ? []
            : ownClassSlots(undefined, listSlots, classId, className, list.examinationTimetable?.classId, list.examinationTimetable?.className);
          return { classId, className, slots: own.length ? own : listClassSlots, own: own.length > 0 };
        });
        if (!perClass.some((c) => c.own) && listSlots.length) {
          for (const c of perClass) if (!c.slots.length) c.slots = listSlots;
        }
        const roomSlots: any[] = [];
        for (const c of perClass) {
          for (const sl of c.slots) {
            const sk = sessionKey(sl.examDate, sessionCodeOf(sl));
            sessionKeys.add(sk);
            totalDates.add(toDateKey(sl.examDate));
            roomSlots.push(sl);
            if (isSessionEnded(sl)) completedSessionKeys.add(sk);
          }
        }
        // Merge overlapping windows for this room, then record one interval per
        // physical window so peak concurrency is not inflated by duplicate
        // session codes for the same period.
        for (const group of groupOverlappingWindows(roomSlots, () => room.id, (sl) => toDateKey(sl.examDate), (sl) => sl.startTime, (sl) => sl.endTime)) {
          const primary = group[0];
          const fallbackStart = primary?.session === 'AFTERNOON' ? 14 * 60 : 8 * 60;
          const starts = group.map((sl) => parseMins(sl.startTime) ?? fallbackStart);
          const ends = group.map((sl) => parseMins(sl.endTime) ?? ((parseMins(sl.startTime) ?? fallbackStart) + 120));
          const start = Math.min(...starts);
          const end = Math.max(...ends);
          if (isSessionEnded({ ...primary, startTime: minsToTime(start), endTime: minsToTime(end) })) continue;
          const configuredCount = query.mode === 'MANUAL' ? Number(query.manualRoomCounts?.[room.id]) : NaN;
          const count = Number.isFinite(configuredCount) && configuredCount > 0
            ? Math.max(1, Math.floor(configuredCount))
            : defaultPerRoom;
          capacityIntervals.push({
            date: toDateKey(primary.examDate),
            start,
            end,
            roomKey: `${list.id}|${room.id}`,
            roomName: room.roomName,
            count,
          });
        }
      }
      totalSessions += sessionKeys.size;
    }
    // Sweep intervals per date to find the largest number of rooms running at once.
    let peakRoomsPerSession = 0;
    const intervalsByDate = new Map<string, Array<{ start: number; end: number; roomKey: string }>>();
    for (const iv of capacityIntervals) {
      if (!intervalsByDate.has(iv.date)) intervalsByDate.set(iv.date, []);
      intervalsByDate.get(iv.date)!.push(iv);
    }
    for (const intervals of intervalsByDate.values()) {
      const events: Array<{ t: number; delta: number; roomKey: string }> = [];
      for (const iv of intervals) {
        events.push({ t: iv.start, delta: 1, roomKey: iv.roomKey });
        events.push({ t: iv.end, delta: -1, roomKey: iv.roomKey });
      }
      // Ends sort before starts at the same minute (touching windows do not overlap).
      events.sort((a, b) => a.t - b.t || a.delta - b.delta);
      const active = new Set<string>();
      for (const e of events) {
        if (e.delta > 0) active.add(e.roomKey); else active.delete(e.roomKey);
        if (active.size > peakRoomsPerSession) peakRoomsPerSession = active.size;
      }
    }

    let staffing: ReturnType<typeof calculateStaffingCapacity> | undefined;
    if (query.selectedTeacherIds) {
      const knownTeacherIds = new Set(allTeachers.map((teacher) => teacher.id));
      const selectedTeacherIds = [...new Set(query.selectedTeacherIds.filter((id) => (
        !query.ignoreOtherListBookings
          ? true
          : query.includeAllTeachers
          ? !shouldLoadAllTeachers || knownTeacherIds.has(id)
          : prevIds.has(id)
      )))];
      const dates = capacityIntervals.map((interval) => interval.date);
      let busyIntervals: Array<{ date: string; start: number; end: number; teacherUserId: string }> = [];
      if (selectedTeacherIds.length && dates.length && !query.ignoreOtherListBookings) {
        const externalAssignments = await prisma.examinationInvigilatorAssignment.findMany({
          where: {
            organizationId,
            examinationListId: { notIn: listIds },
            teacherUserId: { in: selectedTeacherIds },
            examDate: { gte: atNoonUtc(dates.reduce((a, b) => a < b ? a : b)), lte: atNoonUtc(dates.reduce((a, b) => a > b ? a : b)) },
          },
          select: { teacherUserId: true, examDate: true, session: true, startTime: true, endTime: true },
        });
        busyIntervals = externalAssignments.filter((assignment) => !isSessionEnded(assignment)).map((assignment) => {
          const fallbackStart = assignment.session === 'AFTERNOON' ? 14 * 60 : 8 * 60;
          const start = parseMins(assignment.startTime) ?? fallbackStart;
          const end = parseMins(assignment.endTime) ?? start + 120;
          return {
            date: toDateKey(assignment.examDate),
            start,
            end: Math.max(start + 1, end),
            teacherUserId: assignment.teacherUserId,
          };
        });
      }
      staffing = calculateStaffingCapacity(capacityIntervals, busyIntervals, selectedTeacherIds);
    }

    const teachers = query.includeAllTeachers && shouldLoadAllTeachers
      ? allTeachers.map((teacher) => ({ ...teacher, previouslySelected: prevIds.has(teacher.id) }))
      : [...previouslySelectedTeachersById.values()];
    const previouslySelectedTeachers = teachers.filter((t) => t.previouslySelected);
    return {
      lists: lists.map((l) => ({ id: l.id, listCode: l.listCode, examinationName: l.examinationName || l.examinationType?.name || l.name, examinationTypeId: l.examinationTypeId || l.examinationTimetable?.examinationTypeId || l.examinationType?.id || null, examinationTypeName: l.examinationType?.name || null, academicYear: l.academicYear, term: l.term, roomCount: l.rooms.length })),
      teachers,
      previouslySelectedTeacherIds: [...prevIds],
      stats: {
        totalLists: lists.length,
        totalRooms,
        totalSessions,
        totalExamDates: totalDates.size,
        availableTeachers: shouldLoadAllTeachers ? allTeachers.filter((t) => t.active !== false).length : 0,
        previouslySelectedTeachers: previouslySelectedTeachers.length,
        completedSessions: completedSessionKeys.size,
        peakRoomsPerSession,
        staffing,
      },
    };
  }

  async regenerationHistory(organizationId: string, query: { examinationTypeId?: string; examinationListId?: string }) {
    const where: any = { organizationId };
    if (query.examinationTypeId) where.examinationTypeId = query.examinationTypeId;
    const rows = await (prisma as any).examinationInvigilatorRegenerationLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    const filtered = query.examinationListId
      ? rows.filter((r: any) => Array.isArray(r.examinationListIds) && r.examinationListIds.includes(query.examinationListId))
      : rows;
    return filtered;
  }

  /**
   * Examination Invigilators → Room Summary.
   * Aggregates every room + session + class + invigilator across the whole
   * examination period, including rooms/sessions with no invigilator assigned
   * and teachers double-booked into overlapping sessions.
   */
  async roomSummary(organizationId: string, query: any = {}) {
    const listWhere: any = { organizationId };
    const and: any[] = [];
    if (query.examinationListId) listWhere.id = String(query.examinationListId);
    if (query.examinationTypeId) {
      const typeId = String(query.examinationTypeId);
      // Lists may store the type directly or only on their timetable.
      and.push({ OR: [{ examinationTypeId: typeId }, { examinationTimetable: { examinationTypeId: typeId } }] });
    }
    if (query.academicYear) listWhere.academicYear = String(query.academicYear);
    if (query.term) listWhere.term = String(query.term);
    if (and.length) listWhere.AND = and;

    const lists = await prisma.examinationList.findMany({
      where: listWhere,
      include: {
        rooms: { orderBy: { sortOrder: 'asc' }, include: { allocations: true } },
        classes: true,
        examinationType: { select: { id: true, name: true } },
        examinationTimetable: {
          include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } },
        },
      },
      orderBy: [{ academicYear: 'desc' }, { createdAt: 'desc' }],
    });
    if (!lists.length) {
      return {
        rows: [], dates: [], sessions: [], rooms: [], classes: [], lists: [],
        stats: { totalRows: 0, assignedRows: 0, unassignedRows: 0, conflictingTeachers: 0, examDays: 0, rooms: 0 },
        conflicts: [],
      };
    }

    const listIds = lists.map((l) => l.id);
    const classIds = [...new Set(lists.flatMap((l) => [
      ...l.classes.map((c) => c.classId),
      ...l.rooms.flatMap((r) => r.allocations.map((a) => a.classId)),
    ].filter(Boolean)))] as string[];
    const typeIds = [...new Set(lists.flatMap((l) => [l.examinationTypeId, l.examinationTimetable?.examinationTypeId]).filter(Boolean))] as string[];

    const [assignments, initialTimetables] = await Promise.all([
      prisma.examinationInvigilatorAssignment.findMany({
        where: { organizationId, examinationListId: { in: listIds } },
        orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { roomName: 'asc' }, { teacherName: 'asc' }],
      }),
      prisma.classExaminationTimetable.findMany({
        where: {
          organizationId,
          ...(typeIds.length ? { examinationTypeId: { in: typeIds } } : {}),
          ...(classIds.length ? { classId: { in: classIds } } : {}),
        },
        include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } },
      }),
    ]);

    const norm = (v: any) => normNameValue(v);
    const base = (v: any) => baseNameValue(v);
    let timetables = initialTimetables as any[];
    const buildSlotMaps = (rows: any[]) => {
      const maps = new Map<string, Map<string, any>>();
      const put = (key: string, slots: any[]) => {
        if (!key) return;
        if (!maps.has(key)) maps.set(key, new Map());
        const map = maps.get(key)!;
        for (const slot of slots || []) {
          const sk = sessionKey(slot.examDate, sessionCodeOf(slot));
          if (!map.has(sk)) map.set(sk, slot);
        }
      };
      for (const tt of rows) {
        const c = compactNameValue(tt.className);
        const b = base(tt.className);
        const cb = compactNameValue(b);
        put(tt.classId, tt.slots || []);
        put(`name:${norm(tt.className)}`, tt.slots || []);
        if (b && b !== norm(tt.className)) put(`base:${b}`, tt.slots || []);
        if (c) put(`key:${c}`, tt.slots || []);
        if (cb && cb !== c) { put(`keybase:${cb}`, tt.slots || []); put(`key:${cb}`, tt.slots || []); }
      }
      return maps;
    };
    let slotMaps = buildSlotMaps(timetables);
    const classNamesById = new Map<string, string>();
    for (const list of lists) {
      for (const c of list.classes) classNamesById.set(c.classId, c.className);
      for (const room of list.rooms) for (const a of room.allocations) if (a.classId && !classNamesById.has(a.classId)) classNamesById.set(a.classId, a.className);
    }
    const hasTimetable = (classId: string) => {
      const map = pickSlotMap(slotMaps, classId, classNamesById.get(classId));
      return !!map && map.size > 0;
    };
    const missingClassIds = classIds.filter((cid) => !hasTimetable(cid));
    if (missingClassIds.length) {
      const extra = await prisma.classExaminationTimetable.findMany({
        where: { organizationId, classId: { in: missingClassIds }, ...(typeIds.length ? { OR: [{ examinationTypeId: { in: typeIds } }, { examinationTypeId: null }] } : {}) },
        include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } },
      });
      if (extra.length) { timetables = [...timetables, ...extra]; slotMaps = buildSlotMaps(timetables); }
      const still = missingClassIds.filter((cid) => !hasTimetable(cid));
      if (still.length) {
        const extra2 = await prisma.classExaminationTimetable.findMany({
          where: { organizationId, classId: { in: still } },
          include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } },
          orderBy: { updatedAt: 'desc' },
        });
        if (extra2.length) { timetables = [...timetables, ...extra2]; slotMaps = buildSlotMaps(timetables); }
      }
    }
    if (typeIds.length) {
      const withSlots = await prisma.classExaminationTimetable.findMany({
        where: { organizationId, examinationTypeId: { in: typeIds }, slots: { some: {} } },
        include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }] } },
      });
      if (withSlots.length) { timetables = [...timetables, ...withSlots]; slotMaps = buildSlotMaps(timetables); }
    }
    const slotsForClass = (classId?: string | null, className?: string | null) => pickSlotMap(slotMaps, classId, className);

    const fromKey = query.fromDate ? toDateKey(String(query.fromDate)) : '';
    const toKey = query.toDate ? toDateKey(String(query.toDate)) : '';
    const classFilter = String(query.classId || '').trim();
    const roomFilter = String(query.roomId || '').trim();

    const rows: any[] = [];
    for (const list of lists) {
      const listSlots = (list.examinationTimetable?.slots || []) as any[];
      for (const room of list.rooms) {
        if (roomFilter && room.id !== roomFilter) continue;
        const allocClasses = new Map<string, string>();
        for (const a of room.allocations) {
          const key = a.classId || norm(a.className);
          if (key && !allocClasses.has(key)) allocClasses.set(key, a.className || a.classId || 'Class');
        }
        if (!allocClasses.size && list.examinationTimetable?.classId) {
          allocClasses.set(list.examinationTimetable.classId, list.examinationTimetable.className || 'Class');
        }
        const targetClasses = [...allocClasses.entries()].filter(([classId, className]) => {
          if (!classFilter) return true;
          return classId === classFilter || norm(className) === norm(classFilter) || String(classId) === classFilter;
        });
        if (!targetClasses.length) continue;

        // One row per physical room window. Different classes can carry
        // different session codes (or slightly different times) for the same
        // period; merging avoids showing a covered room as multiple
        // unassigned rows.
        const perClass = targetClasses.map(([classId, className]) => {
          const map = slotsForClass(classId, className);
          const own = map && map.size ? [...map.values()] : [];
          const listClassSlots = own.length
            ? []
            : ownClassSlots(undefined, listSlots, classId, className, list.examinationTimetable?.classId, list.examinationTimetable?.className);
          return { classId, className, slots: own.length ? own : listClassSlots, own: own.length > 0 };
        });
        // Cover a room from the list timetable only when no allocated class
        // has its own timetable; otherwise a known exam already defines the
        // room's invigilation window.
        if (!perClass.some((c) => c.own) && listSlots.length) {
          for (const c of perClass) if (!c.slots.length) c.slots = listSlots;
        }
        const rawRows = new Map<string, { slot: any; classNames: Set<string>; sessionCodes: Set<string> }>();
        for (const c of perClass) {
          for (const slot of c.slots) {
            const key = `${sessionKey(slot.examDate, sessionCodeOf(slot))}|${slot.startTime || ''}|${slot.endTime || ''}`;
            if (!rawRows.has(key)) rawRows.set(key, { slot, classNames: new Set(), sessionCodes: new Set() });
            const entry = rawRows.get(key)!;
            entry.classNames.add(c.className);
            entry.sessionCodes.add(sessionCodeOf(slot));
          }
        }
        const merged = groupOverlappingWindows(
          [...rawRows.values()],
          () => room.id,
          (entry) => toDateKey(entry.slot.examDate),
          (entry) => entry.slot.startTime,
          (entry) => entry.slot.endTime,
        );

        for (const group of merged) {
          const primary = group[0].slot;
          const date = toDateKey(primary.examDate);
          if (fromKey && date < fromKey) continue;
          if (toKey && date > toKey) continue;
          const startValues = group.map((entry) => parseMins(entry.slot.startTime)).filter((v): v is number => v != null);
          const endValues = group.map((entry) => parseMins(entry.slot.endTime)).filter((v): v is number => v != null);
          const startTime = startValues.length ? minsToTime(Math.min(...startValues)) : (primary.startTime || '');
          const endTime = endValues.length ? minsToTime(Math.max(...endValues)) : (primary.endTime || '');
          const sessionCode = sessionCodeOf(primary);
          const sessionCodes = [...new Set(group.flatMap((entry) => [...entry.sessionCodes]))];
          const classNames = [...new Set(group.flatMap((entry) => [...entry.classNames]))].sort();
          const rowStart = parseMins(startTime);
          const rowEnd = parseMins(endTime);
          const roomAssignments = assignments.filter((a: any) => {
            if (a.roomId !== room.id || toDateKey(a.examDate) !== date) return false;
            const aStart = parseMins(a.startTime);
            const aEnd = parseMins(a.endTime);
            if (aStart != null && aEnd != null && rowStart != null && rowEnd != null) return aStart < rowEnd && rowStart < aEnd;
            return sessionCodes.includes(sessionCodeOf(a));
          });
          const assigned: any[] = [];
          const seenTeachers = new Set<string>();
          for (const a of roomAssignments) {
            if (seenTeachers.has(a.teacherUserId)) continue;
            seenTeachers.add(a.teacherUserId);
            assigned.push(a);
          }
          const windowKey = `${startTime || sessionCode}-${endTime || ''}`;
          rows.push({
            id: `${list.id}|${room.id}|${date}|${windowKey}`,
            examinationListId: list.id,
            listCode: list.listCode || null,
            examinationCode: list.examinationCode || list.examinationTimetable?.examinationCode || null,
            examinationName: list.examinationName || list.examinationType?.name || list.examinationTimetable?.name || 'Examination',
            examinationTypeId: list.examinationTypeId || list.examinationTimetable?.examinationTypeId || null,
            examinationTypeName: list.examinationType?.name || null,
            academicYear: list.academicYear,
            term: list.term,
            date,
            session: primary.session,
            sessionCode,
            sessionCodes,
            sessionName: sessionNameOf(primary),
            startTime,
            endTime,
            roomId: room.id,
            roomName: room.roomName,
            roomNumber: room.roomNumber || null,
            roomCapacity: room.capacity,
            classNames,
            invigilators: assigned.map((a: any) => ({
              id: a.id,
              teacherUserId: a.teacherUserId,
              teacherName: a.teacherName,
              teacherEmail: a.teacherEmail || null,
              status: a.status,
              assignmentType: a.assignmentType,
            })),
            status: assigned.length ? 'ASSIGNED' : 'UNASSIGNED',
            completed: isSessionEnded({ ...primary, startTime, endTime }),
          });
        }
      }
    }

    // Overlap conflicts: the same teacher in two rooms whose session times overlap.
    const mins = (t?: string | null) => {
      const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(t || '').trim());
      return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    };
    const byTeacherDay = new Map<string, any[]>();
    for (const row of rows) {
      for (const inv of row.invigilators) {
        const key = `${inv.teacherUserId}|${row.date}`;
        if (!byTeacherDay.has(key)) byTeacherDay.set(key, []);
        byTeacherDay.get(key)!.push({ row, inv });
      }
    }
    const conflictKeys = new Set<string>();
    const conflicts: any[] = [];
    for (const [, entries] of byTeacherDay) {
      for (let i = 0; i < entries.length; i += 1) {
        for (let j = i + 1; j < entries.length; j += 1) {
          const a = entries[i];
          const b = entries[j];
          if (a.row.id === b.row.id) continue;
          const aStart = mins(a.row.startTime);
          const aEnd = mins(a.row.endTime);
          const bStart = mins(b.row.startTime);
          const bEnd = mins(b.row.endTime);
          const overlap = aStart != null && aEnd != null && bStart != null && bEnd != null
            ? aStart < bEnd && bStart < aEnd
            : a.row.sessionCode === b.row.sessionCode;
          if (!overlap) continue;
          conflictKeys.add(a.row.id);
          conflictKeys.add(b.row.id);
          conflicts.push({
            teacherUserId: a.inv.teacherUserId,
            teacherName: a.inv.teacherName,
            date: a.row.date,
            sessionCode: a.row.sessionCode,
            rooms: [a.row.roomName, b.row.roomName],
            rowIds: [a.row.id, b.row.id],
          });
        }
      }
    }
    for (const row of rows) row.hasConflict = conflictKeys.has(row.id);

    rows.sort((a, b) => a.date.localeCompare(b.date) || String(a.startTime).localeCompare(String(b.startTime)) || a.roomName.localeCompare(b.roomName));

    const dates = [...new Set(rows.map((r) => r.date))].sort();
    const sessionsMap = new Map<string, any>();
    for (const row of rows) if (!sessionsMap.has(row.sessionCode)) sessionsMap.set(row.sessionCode, { code: row.sessionCode, name: row.sessionName, startTime: row.startTime, endTime: row.endTime });
    const roomsMap = new Map<string, any>();
    for (const row of rows) if (!roomsMap.has(row.roomId)) roomsMap.set(row.roomId, { id: row.roomId, roomName: row.roomName, roomNumber: row.roomNumber });
    const classesSet = new Set<string>();
    for (const row of rows) for (const c of row.classNames) classesSet.add(c);
    const assignedRows = rows.filter((r) => r.invigilators.length > 0).length;

    return {
      rows,
      dates,
      sessions: [...sessionsMap.values()].sort((a, b) => String(a.startTime).localeCompare(String(b.startTime))),
      rooms: [...roomsMap.values()].sort((a, b) => a.roomName.localeCompare(b.roomName)),
      classes: [...classesSet].sort(),
      lists: lists.map((l) => ({
        id: l.id,
        listCode: l.listCode,
        examinationName: l.examinationName || l.examinationType?.name || null,
        examinationTypeId: l.examinationTypeId || l.examinationTimetable?.examinationTypeId || l.examinationType?.id || null,
        examinationTypeName: l.examinationType?.name || null,
        academicYear: l.academicYear,
        term: l.term,
      })),
      stats: {
        totalRows: rows.length,
        assignedRows,
        unassignedRows: rows.length - assignedRows,
        conflictingTeachers: new Set(conflicts.map((c) => c.teacherUserId)).size,
        examDays: dates.length,
        rooms: roomsMap.size,
      },
      conflicts,
    };
  }

  /**
   * Examination Lists → View → Attendance.
   * Returns monitoring rows (per room/date/session), the dynamic register for
   * every allocated student, and recent check-ins for the live monitor.
   */
  async attendanceOverview(organizationId: string, query: any = {}) {
    const examinationListId = String(query.examinationListId || '');
    if (!examinationListId) throw new AppError(400, 'examinationListId is required');

    const list = await prisma.examinationList.findFirst({
      where: { id: examinationListId, organizationId },
      include: {
        examinationType: { select: { id: true, name: true } },
        examinationTimetable: {
          include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }], include: { courses: true } } },
        },
        rooms: { orderBy: { sortOrder: 'asc' }, include: { allocations: { orderBy: [{ className: 'asc' }, { studentName: 'asc' }] } } },
        classes: { orderBy: { className: 'asc' } },
        allocations: true,
      },
    });
    if (!list) throw new AppError(404, 'Examination list not found');

    const classIds = [...new Set([
      ...list.classes.map((c) => c.classId),
      ...list.rooms.flatMap((r) => r.allocations.map((a) => a.classId)),
    ].filter(Boolean))] as string[];
    const typeIds = [list.examinationTypeId, list.examinationTimetable?.examinationTypeId].filter(Boolean) as string[];

    const [timetables, attendance] = await Promise.all([
      prisma.classExaminationTimetable.findMany({
        where: {
          organizationId,
          ...(classIds.length ? { classId: { in: classIds } } : {}),
          ...(typeIds.length ? { examinationTypeId: { in: typeIds } } : {}),
        },
        include: { slots: { orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }], include: { courses: true } } },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.examinationAttendance.findMany({
        where: { organizationId, examinationListId },
        orderBy: [{ markedAt: 'desc' }, { updatedAt: 'desc' }],
      }),
    ]);

    const norm = (v: any) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const baseName = (v: any) => norm(v).replace(/\s+[a-z]$/i, '').trim();
    const slotMaps = new Map<string, Map<string, any>>();
    const putSlots = (key: string, slots: any[]) => {
      if (!key) return;
      if (!slotMaps.has(key)) slotMaps.set(key, new Map());
      const map = slotMaps.get(key)!;
      for (const slot of slots || []) {
        const sk = sessionKey(slot.examDate, sessionCodeOf(slot));
        if (!map.has(sk)) map.set(sk, slot);
      }
    };
    for (const tt of timetables) {
      const c = compactNameValue(tt.className);
      const b = baseName(tt.className);
      const cb = compactNameValue(b);
      putSlots(tt.classId, tt.slots || []);
      putSlots(`name:${norm(tt.className)}`, tt.slots || []);
      if (b && b !== norm(tt.className)) putSlots(`base:${b}`, tt.slots || []);
      if (c) putSlots(`key:${c}`, tt.slots || []);
      if (cb && cb !== c) { putSlots(`keybase:${cb}`, tt.slots || []); putSlots(`key:${cb}`, tt.slots || []); }
    }
    // Make sure the list's own timetable is always represented.
    if (list.examinationTimetable) {
      putSlots(list.examinationTimetable.classId, list.examinationTimetable.slots || []);
      putSlots(`name:${norm(list.examinationTimetable.className)}`, list.examinationTimetable.slots || []);
    }
    const fallbackSlots = list.examinationTimetable?.slots || [];
    const slotsFor = (classId?: string | null, className?: string | null) => {
      const n = norm(className);
      const b = baseName(className);
      return slotMaps.get(String(classId || '')) || slotMaps.get(`name:${n}`) || (b ? slotMaps.get(`base:${b}`) : undefined) || (b ? slotMaps.get(`name:${b}`) : undefined);
    };

    const classSlotMap = new Map<string, Map<string, any>>();
    for (const c of list.classes) {
      const map = slotsFor(c.classId, c.className);
      classSlotMap.set(c.classId, map && map.size ? map : new Map());
    }
    for (const room of list.rooms) {
      for (const a of room.allocations) {
        if (!a.classId || classSlotMap.has(a.classId)) continue;
        const map = slotsFor(a.classId, a.className);
        classSlotMap.set(a.classId, map && map.size ? map : new Map());
      }
    }
    const hasAnyClassSlots = [...classSlotMap.values()].some((m) => m.size > 0);

    const courseLabel = (slot: any) => {
      const names = (Array.isArray(slot?.courses) && slot.courses.length ? slot.courses : [])
        .map((c: any) => String(c?.courseName || '').trim())
        .filter(Boolean);
      return [...new Set(names)].join(' & ') || slot?.courseName || null;
    };

    const columnMap = new Map<string, any>();
    for (const map of classSlotMap.values()) {
      for (const [key, slot] of map.entries()) {
        if (!columnMap.has(key)) columnMap.set(key, {
          key,
          date: toDateKey(slot.examDate),
          session: slot.session,
          sessionCode: sessionCodeOf(slot),
          sessionName: sessionNameOf(slot),
          startTime: slot.startTime || '',
          endTime: slot.endTime || '',
          courseName: courseLabel(slot),
        });
      }
    }
    if (!columnMap.size) {
      for (const slot of fallbackSlots) {
        const key = sessionKey(slot.examDate, sessionCodeOf(slot));
        if (!columnMap.has(key)) columnMap.set(key, {
          key,
          date: toDateKey(slot.examDate),
          session: slot.session,
          sessionCode: sessionCodeOf(slot),
          sessionName: sessionNameOf(slot),
          startTime: slot.startTime || '',
          endTime: slot.endTime || '',
          courseName: courseLabel(slot),
        });
      }
    }
    const columns = [...columnMap.values()].sort((a, b) => a.date.localeCompare(b.date) || String(a.startTime).localeCompare(String(b.startTime)) || a.sessionCode.localeCompare(b.sessionCode));

    const attendanceByKey = new Map<string, any>();
    for (const rec of attendance) {
      attendanceByKey.set(`${rec.studentId}|${toDateKey(rec.examDate)}|${rec.sessionCode}`, rec);
    }

    // Register: every allocated student, one cell per timetable date/session.
    const students: any[] = [];
    for (const room of list.rooms) {
      for (const a of room.allocations) {
        const map = classSlotMap.get(a.classId) || (hasAnyClassSlots ? new Map() : null);
        const cells: Record<string, any> = {};
        let present = 0; let absent = 0; let excused = 0; let late = 0; let checked = 0; let expected = 0;
        for (const column of columns) {
          const isExpected = map ? map.has(column.key) : !hasAnyClassSlots;
          if (!isExpected) {
            cells[column.key] = { status: null, expected: false, label: '—' };
            continue;
          }
          expected += 1;
          const rec = attendanceByKey.get(`${a.studentId}|${column.date}|${column.sessionCode}`) || null;
          const status = rec?.status || 'NOT_CHECKED';
          if (rec) checked += 1;
          if (status === 'PRESENT') present += 1;
          else if (status === 'ABSENT') absent += 1;
          else if (status === 'EXCUSED') excused += 1;
          else if (status === 'LATE') late += 1;
          cells[column.key] = {
            status,
            expected: true,
            label: status === 'NOT_CHECKED' ? 'Not Checked' : status.charAt(0) + status.slice(1).toLowerCase(),
            markedAt: rec?.markedAt || null,
            markedByName: rec?.markedByName || null,
            notes: rec?.notes || null,
          };
        }
        students.push({
          id: a.id,
          studentId: a.studentId,
          studentCode: a.studentCode || null,
          studentName: a.studentName,
          classId: a.classId,
          className: a.className,
          roomId: room.id,
          roomName: room.roomName,
          roomNumber: room.roomNumber || null,
          cells,
          summary: {
            expected,
            checked,
            notChecked: Math.max(0, expected - checked),
            present,
            absent,
            late,
            excused,
            attendanceRate: expected ? Math.round((checked / expected) * 100) : 0,
          },
        });
      }
    }
    students.sort((a, b) => a.roomName.localeCompare(b.roomName) || a.className.localeCompare(b.className) || a.studentName.localeCompare(b.studentName));

    // Monitoring: room + session expected counts and completion state.
    const now = kigaliNowParts(new Date());
    const monitorRows: any[] = [];
    for (const room of list.rooms) {
      const classSlotKeys = new Set<string>();
      for (const a of room.allocations) {
        const map = classSlotMap.get(a.classId);
        if (map) for (const key of map.keys()) classSlotKeys.add(key);
      }
      const keys = hasAnyClassSlots ? [...classSlotKeys] : columns.map((c) => c.key);
      for (const key of keys) {
        const column = columnMap.get(key);
        if (!column) continue;
        const expectedStudents = room.allocations.filter((a) => {
          const map = classSlotMap.get(a.classId);
          return map ? map.has(key) : !hasAnyClassSlots;
        });
        if (!expectedStudents.length) continue;
        const expectedByStudent = new Map(expectedStudents.map((a) => [a.studentId, a]));
        const roomRecords = attendance.filter((r) => r.roomId === room.id && toDateKey(r.examDate) === column.date && r.sessionCode === column.sessionCode && expectedByStudent.has(r.studentId));
        const present = roomRecords.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').length;
        const absent = roomRecords.filter((r) => r.status === 'ABSENT').length;
        const excused = roomRecords.filter((r) => r.status === 'EXCUSED').length;
        const checked = roomRecords.length;
        const expected = expectedStudents.length;
        const [eh, em] = String(column.endTime || '23:59').split(':').map(Number);
        const ended = now.dateKey > column.date || (now.dateKey === column.date && now.minutes > (eh || 0) * 60 + (em || 0));
        const status = checked === 0 ? (ended ? 'NOT_DONE' : 'NOT_STARTED') : checked >= expected ? 'COMPLETED' : 'IN_PROGRESS';
        monitorRows.push({
          key: `${room.id}|${key}`,
          date: column.date,
          session: column.session,
          sessionCode: column.sessionCode,
          sessionName: column.sessionName,
          startTime: column.startTime,
          endTime: column.endTime,
          courseName: column.courseName,
          roomId: room.id,
          roomName: room.roomName,
          roomNumber: room.roomNumber || null,
          classNames: [...new Set(expectedStudents.map((a) => a.className))].sort(),
          expected,
          present,
          absent,
          excused,
          notChecked: Math.max(0, expected - checked),
          completion: expected ? Math.round((checked / expected) * 100) : 0,
          status,
        });
      }
    }
    monitorRows.sort((a, b) => a.date.localeCompare(b.date) || String(a.startTime).localeCompare(String(b.startTime)) || a.roomName.localeCompare(b.roomName));

    const applyFilters = (row: any) => {
      if (query.date && row.date !== toDateKey(String(query.date))) return false;
      if (query.sessionCode && row.sessionCode !== String(query.sessionCode)) return false;
      if (query.roomId && row.roomId !== String(query.roomId)) return false;
      if (query.classId && !row.classNames?.some((name: string) => name === query.classId || norm(name) === norm(query.classId))) return false;
      return true;
    };
    const filteredMonitor = monitorRows.filter(applyFilters);
    const summary = filteredMonitor.reduce((acc, r) => {
      acc.expected += r.expected; acc.present += r.present; acc.absent += r.absent; acc.excused += r.excused; acc.notChecked += r.notChecked;
      return acc;
    }, { expected: 0, present: 0, absent: 0, excused: 0, notChecked: 0 });
    const completion = summary.expected ? Math.round(((summary.expected - summary.notChecked) / summary.expected) * 100) : 0;

    const statusCounts = { notStarted: 0, inProgress: 0, completed: 0, notDone: 0 };
    for (const r of filteredMonitor) {
      if (r.status === 'NOT_STARTED') statusCounts.notStarted += 1;
      else if (r.status === 'IN_PROGRESS') statusCounts.inProgress += 1;
      else if (r.status === 'COMPLETED') statusCounts.completed += 1;
      else statusCounts.notDone += 1;
    }

    const recentCheckIns = attendance
      .filter((r) => r.markedAt)
      .slice(0, 50)
      .map((r) => {
        const room = list.rooms.find((x) => x.id === r.roomId);
        return {
          id: r.id,
          studentId: r.studentId,
          studentName: r.studentName,
          studentCode: r.studentCode,
          className: r.className,
          roomId: r.roomId,
          roomName: room?.roomName || '',
          roomNumber: room?.roomNumber || null,
          examDate: toDateKey(r.examDate),
          sessionCode: r.sessionCode,
          sessionName: r.sessionName,
          status: r.status,
          markedAt: r.markedAt,
          markedByName: r.markedByName,
        };
      });

    const roomOptions = list.rooms.map((r) => ({ id: r.id, roomName: r.roomName, roomNumber: r.roomNumber }));
    const classNames = [...new Set([
      ...list.classes.map((c) => c.className),
      ...list.rooms.flatMap((r) => r.allocations.map((a) => a.className)),
    ].filter(Boolean))].sort();

    return {
      list: {
        id: list.id,
        listCode: list.listCode,
        examinationCode: list.examinationCode || list.examinationTimetable?.examinationCode || null,
        examinationName: list.examinationName || list.examinationType?.name || list.name || 'Examination',
        examinationTypeName: list.examinationType?.name || null,
        academicYear: list.academicYear,
        term: list.term,
        status: list.status,
        startDate: list.startDate ? toDateKey(list.startDate) : null,
        endDate: list.endDate ? toDateKey(list.endDate) : null,
      },
      columns,
      monitoring: { rows: filteredMonitor, allRows: monitorRows, summary: { ...summary, completion, totalRooms: new Set(filteredMonitor.map((r) => r.roomId)).size, statusCounts } },
      register: {
        students,
        columns,
        totalStudents: students.length,
        summary: students.reduce((acc, s) => {
          acc.expected += s.summary.expected; acc.checked += s.summary.checked; acc.notChecked += s.summary.notChecked;
          acc.present += s.summary.present; acc.absent += s.summary.absent; acc.excused += s.summary.excused; acc.late += s.summary.late;
          return acc;
        }, { expected: 0, checked: 0, notChecked: 0, present: 0, absent: 0, excused: 0, late: 0 }),
        statusCounts,
      },
      recentCheckIns,
      filters: {
        dates: [...new Set(columns.map((c) => c.date))].sort(),
        sessions: [...new Map(columns.map((c) => [c.sessionCode, { code: c.sessionCode, name: c.sessionName, startTime: c.startTime, endTime: c.endTime }])).values()],
        rooms: roomOptions,
        classes: classNames,
      },
    };
  }

  async dashboard(organizationId: string, examinationListId: string) {
    const ctx = await this.context(organizationId, { examinationListId });
    if (!ctx.selected) throw new AppError(404, 'Examination list not found');
    const { rooms, sessions, assignments, coverage } = ctx.selected as any;
    const daySet = new Set(sessions.map((s: any) => s.examDate));
    const coverageRows = Array.isArray(coverage) ? coverage : [];
    const requiredKeys = coverageRows.length
      ? coverageRows.map((c: any) => `${c.examDate}|${sessionCodeOf(c)}|${c.roomId}`)
      : (() => { const keys: string[] = []; for (const s of sessions) for (const r of rooms) keys.push(`${s.examDate}|${sessionCodeOf(s)}|${r.id}`); return keys; })();
    const assignedKeys = new Set(assignments.map((a: any) => `${toDateKey(a.examDate)}|${sessionCodeOf(a)}|${a.roomId}`));
    const unassignedRooms = requiredKeys.filter((k: string) => !assignedKeys.has(k)).length;
    const teacherSet = new Set(assignments.map((a: any) => a.teacherUserId));
    return {
      stats: {
        totalExaminationDays: daySet.size,
        totalExaminationRooms: rooms.length,
        availableTeachers: ctx.teachers.filter((t: any) => t.active).length,
        assignedInvigilators: teacherSet.size,
        unassignedRooms,
        totalAssignments: assignments.length,
      },
      selected: ctx.selected,
      teachers: ctx.teachers,
    };
  }

  private async generateForLists(organizationId: string, listIds: string[], body: {
    examinationListId?: string;
    examinationListIds?: string[];
    examinationTypeId?: string;
    teacherIds: string[];
    mode: 'AUTO' | 'MANUAL';
    rotationMode?: 'PER_SESSION' | 'DAILY' | 'NONE';
    defaultPerRoom?: number;
    manual?: { rooms: ManualRoomConfig[] };
    replaceExisting?: boolean;
    performedBy?: { id?: string; name?: string };
    ignoreOtherListBookings?: boolean;
    /** Selected lists that have not been regenerated yet; their stale assignments must not block this list. */
    ignoreOtherListIds?: string[];
  }) {
    const ids = [...new Set(listIds.filter(Boolean))];
    if (!ids.length) throw new AppError(400, 'No examination lists selected');
    const scopeWhere: any = { organizationId, id: { in: ids } };
    if (body.examinationTypeId) {
      scopeWhere.AND = [{
        OR: [
          { examinationTypeId: body.examinationTypeId },
          { examinationTimetable: { examinationTypeId: body.examinationTypeId } },
        ],
      }];
    }
    const valid = await prisma.examinationList.findMany({
      where: scopeWhere,
      select: { id: true, rooms: { select: { id: true } } },
    });
    if (valid.length !== ids.length) throw new AppError(404, 'One or more selected examination lists were not found in the selected examination type');
    // Only lists that actually contain rooms can receive invigilators; never
    // fall back to other lists just because a selected one is empty.
    const withRooms = valid.filter((l) => l.rooms.length > 0);
    if (!withRooms.length) throw new AppError(400, 'The selected examination lists have no rooms to invigilate');
    let created = 0;
    let success = 0;
    let skippedCompletedSessions = 0;
    let preservedCompletedAssignments = 0;
    let peakDemand = 0;
    let teacherShortfall = 0;
    const unassigned: any[] = [];
    const assignments: any[] = [];
    const classesWithoutTimetable = new Set<string>();
    const roomsUsingListTimetable = new Set<string>();
    const failures: Array<{ examinationListId: string; message: string }> = [];
    const generatedIds = new Set<string>();
    const orderedIds = withRooms.map((l) => l.id);
    for (const id of orderedIds) {
      try {
        // Later lists in this batch still hold their old assignments. Those
        // are about to be replaced, so they must not make teachers look busy
        // and starve the list currently being generated. Lists already
        // generated stay visible to prevent double-booking across the batch.
        const ignoreOtherListIds = orderedIds.filter((otherId) => otherId !== id && !generatedIds.has(otherId));
        const res = await this.generate(
          organizationId,
          { ...body, examinationListId: id, examinationListIds: undefined, ignoreOtherListIds },
          [...generatedIds],
        );
        generatedIds.add(id);
        success += 1;
        created += res.created || 0;
        skippedCompletedSessions += Number((res as any).skippedCompletedSessions || 0);
        preservedCompletedAssignments += Number((res as any).preservedCompletedAssignments || 0);
        const cap = (res as any).capacity;
        if (cap) {
          peakDemand = Math.max(peakDemand, Number(cap.peakRooms || 0));
          teacherShortfall = Math.max(teacherShortfall, Number(cap.shortfall || 0));
        }
        if (Array.isArray(res.unassigned)) unassigned.push(...res.unassigned);
        if (Array.isArray(res.assignments)) assignments.push(...res.assignments);
        for (const c of ((res as any).classesWithoutTimetable || []) as string[]) classesWithoutTimetable.add(c);
        for (const r of ((res as any).roomsUsingListTimetable || []) as string[]) roomsUsingListTimetable.add(r);
      } catch (e: any) {
        failures.push({ examinationListId: id, message: e?.message || 'Generation failed' });
      }
    }
    if (!success && failures.length) {
      throw new AppError(400, `Invigilator generation failed for all selected lists: ${failures.slice(0, 3).map((f) => f.message).join('; ')}`);
    }
    return { created, unassigned, assignments, generatedLists: success, failures, skippedCompletedSessions, preservedCompletedAssignments, capacity: { peakRooms: peakDemand, shortfall: teacherShortfall, availableTeachers: [...new Set(body.teacherIds || [])].length }, classesWithoutTimetable: [...classesWithoutTimetable].sort(), roomsUsingListTimetable: [...roomsUsingListTimetable].sort() };
  }

  async generate(organizationId: string, body: {
    examinationListId?: string;
    examinationListIds?: string[];
    examinationTypeId?: string;
    teacherIds: string[];
    mode: 'AUTO' | 'MANUAL';
    rotationMode?: 'PER_SESSION' | 'DAILY' | 'NONE';
    defaultPerRoom?: number;
    manual?: { rooms: ManualRoomConfig[] };
    replaceExisting?: boolean;
    performedBy?: { id?: string; name?: string };
    ignoreOtherListBookings?: boolean;
    ignoreOtherListIds?: string[];
  }, generatedListIds: string[] = []) {
    if (Array.isArray(body.examinationListIds) && body.examinationListIds.length) {
      return this.generateForLists(organizationId, body.examinationListIds, body);
    }
    if (body.examinationTypeId && !body.examinationListId) {
      const lists = await prisma.examinationList.findMany({
        where: {
          organizationId,
          rooms: { some: {} },
          OR: [
            { examinationTypeId: body.examinationTypeId },
            { examinationTimetable: { examinationTypeId: body.examinationTypeId } },
          ],
        },
        select: { id: true },
      });
      if (!lists.length) throw new AppError(400, 'No examination lists with rooms found for the selected examination type');
      return this.generateForLists(organizationId, lists.map((l) => l.id), body);
    }
    if (!body.examinationListId) throw new AppError(400, 'examinationListId or examinationTypeId is required');
    const list = await loadExamAndList(organizationId, body.examinationListId);
    const rooms = list.rooms as any[];
    if (!rooms.length) throw new AppError(400, 'No examination rooms found for this list');

    const teacherIds = [...new Set((body.teacherIds || []).filter(Boolean))];
    if (!teacherIds.length) throw new AppError(400, 'Select at least one teacher/invigilator');

    const allTeachers = await getTeachers(organizationId);
    const teacherMap = new Map(allTeachers.map((t) => [t.id, t]));
    const teachers = teacherIds.map((id) => teacherMap.get(id)).filter(Boolean) as any[];
    if (!teachers.length) throw new AppError(400, 'Selected teachers could not be found');

    // Build classId -> (date|session -> slot) from timetables in same exam type/scope
    const typeId = list.examinationTypeId || list.examinationTimetable?.examinationTypeId || null;
    const timetableWhere: any = { organizationId };
    if (typeId) timetableWhere.examinationTypeId = typeId;
    else if (list.examinationTimetableId) timetableWhere.id = list.examinationTimetableId;
    else timetableWhere.id = '__none__';
    let scopeTimetables = await prisma.classExaminationTimetable.findMany({
      where: timetableWhere,
      include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } },
    });

    // Also include list's own timetable if not present
    if (list.examinationTimetableId && !scopeTimetables.some((t) => t.id === list.examinationTimetableId)) {
      const own = await prisma.classExaminationTimetable.findFirst({ where: { id: list.examinationTimetableId, organizationId }, include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } } });
      if (own) scopeTimetables = [own, ...scopeTimetables];
    }

    const normName = (v: any) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const baseName = (v: any) => normName(v).replace(/\s+[a-z]$/i, '').trim();
    const buildSlotMap = (tts: any[]) => {
      const m = new Map<string, Map<string, any>>();
      for (const tt of tts) {
        const n = normName(tt.className);
        const b = baseName(tt.className);
        const c = compactNameValue(tt.className);
        const cb = compactNameValue(b);
        const keys = [tt.classId, `name:${n}`, b && b !== n ? `base:${b}` : null, b && b !== n ? `name:${b}` : null, c ? `key:${c}` : null, cb && cb !== c ? `keybase:${cb}` : null, cb && cb !== c ? `key:${cb}` : null].filter(Boolean) as string[];
        for (const k of keys) {
          if (!m.has(k)) m.set(k, new Map());
          const cm = m.get(k)!;
          for (const sl of (tt.slots || [])) {
            const sk = sessionKey(sl.examDate, sessionCodeOf(sl));
            if (!cm.has(sk)) cm.set(sk, sl);
          }
        }
      }
      return m;
    };
    let classSlotMap = buildSlotMap(scopeTimetables);

    // Ensure timetables for allocated classes are loaded (handles mixed/other-type edge cases)
    const allAllocClassIds = [...new Set(rooms.flatMap((r: any) => ((r.allocations || []) as any[]).map((a) => a.classId).filter(Boolean)))];
    const allocClassNameById = new Map<string, string>();
    for (const r of rooms as any[]) for (const a of (r.allocations || []) as any[]) if (a.classId && !allocClassNameById.has(a.classId)) allocClassNameById.set(a.classId, a.className || a.classId);
    const missingOrEmpty = allAllocClassIds.filter((cid) => {
      const m = pickSlotMap(classSlotMap, cid, allocClassNameById.get(cid));
      return !m || m.size === 0;
    });
    if (missingOrEmpty.length) {
      const extra = await prisma.classExaminationTimetable.findMany({
        where: { organizationId, classId: { in: missingOrEmpty }, ...(typeId ? { OR: [{ examinationTypeId: typeId }, { examinationTypeId: null }] } : {}) },
        include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } },
      });
      if (extra.length) { scopeTimetables = [...scopeTimetables, ...extra]; classSlotMap = buildSlotMap(scopeTimetables); }
      const stillMissing = missingOrEmpty.filter((cid) => { const m = pickSlotMap(classSlotMap, cid, allocClassNameById.get(cid)); return !m || m.size === 0; });
      if (stillMissing.length) {
        const extra2 = await prisma.classExaminationTimetable.findMany({
          where: { organizationId, classId: { in: stillMissing } },
          include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } },
          orderBy: { updatedAt: 'desc' },
        });
        if (extra2.length) { scopeTimetables = [...scopeTimetables, ...extra2]; classSlotMap = buildSlotMap(scopeTimetables); }
      }
    }
    // Also load any other timetables in same type that have slots (covers classId/name mismatches)
    if (typeId) {
      const withSlots = await prisma.classExaminationTimetable.findMany({
        where: { organizationId, examinationTypeId: typeId, slots: { some: {} } },
        include: { slots: { orderBy: [{ examDate: 'asc' }, { session: 'asc' }] } },
      });
      if (withSlots.length) { scopeTimetables = [...scopeTimetables, ...withSlots]; classSlotMap = buildSlotMap(scopeTimetables); }
    }

    // Only generate invigilation where room has at least one allocated class with an exam in that date/session
    const defaultPerRoom = Math.max(1, Number(body.defaultPerRoom || 1));
    const manualRooms = new Map<string, ManualRoomConfig>();
    for (const r of body.manual?.rooms || []) manualRooms.set(r.roomId, r);

    const rawNeeds: Array<{ room: any; session: any; count: number }> = [];
    const seenNeed = new Set<string>();
    const listSlots = (list.examinationTimetable?.slots || []) as any[];
    const classesWithoutTimetable = new Set<string>();
    const roomsUsingListTimetable = new Set<string>();
    for (const r of rooms) {
      const allocClassIds = [...new Set(((r.allocations as any[]) || []).map((a) => a.classId).filter(Boolean))];
      const classIds = allocClassIds.length ? allocClassIds : (list.examinationTimetable?.classId ? [list.examinationTimetable.classId] : []);
      const perClass = classIds.map((classId) => {
        const alloc = ((r.allocations as any[]) || []).find((a) => a.classId === classId);
        const className = String(alloc?.className || classId);
        const sm = pickSlotMap(classSlotMap, classId, alloc?.className);
        const own = sm && sm.size ? [...sm.values()] : [];
        const listClassSlots = own.length
          ? []
          : ownClassSlots(undefined, listSlots, classId, alloc?.className, list.examinationTimetable?.classId, list.examinationTimetable?.className);
        const slots = own.length ? own : listClassSlots;
        const usingListTimetable = !own.length && slots.length > 0;
        if (!own.length) classesWithoutTimetable.add(className);
        if (usingListTimetable) roomsUsingListTimetable.add(r.roomName);
        return { classId, className, slots, own: own.length > 0, usingListTimetable };
      });
      // If any allocated class has its own exam timetable, that timetable defines
      // when this room needs an invigilator. Do NOT invent needs from the list
      // timetable for other classes in the same room - that inflates peak demand
      // and can leave genuinely examined rooms unassigned.
      // If no class has its own timetable, fall back to the list timetable so the
      // room is still covered when the exam is scheduled at list level.
      if (!perClass.some((c) => c.own) && listSlots.length) {
        for (const c of perClass) {
          if (!c.slots.length) { c.slots = listSlots; c.usingListTimetable = true; }
        }
        roomsUsingListTimetable.add(r.roomName);
      }
      for (const c of perClass) {
        if (!c.slots.length) continue;
        for (const sl of c.slots) {
          const key = sessionKey(sl.examDate, sessionCodeOf(sl));
          const needKey = `${r.id}|${key}|${sl.startTime || ''}|${sl.endTime || ''}`;
          if (seenNeed.has(needKey)) continue;
          seenNeed.add(needKey);
          const session = {
            examDate: toDateKey(sl.examDate),
            session: sl.session as 'MORNING' | 'AFTERNOON',
            sessionCode: sessionCodeOf(sl),
            sessionName: sessionNameOf(sl),
            startTime: sl.startTime || (sl.session === 'MORNING' ? '08:00' : '14:00'),
            endTime: sl.endTime || (sl.session === 'MORNING' ? '10:00' : '16:00'),
            courseName: sl.courseName || null,
          };
          let count = defaultPerRoom;
          const cfg = manualRooms.get(r.id);
          if (body.mode === 'MANUAL' && cfg) {
            const sk = sessionKey(session.examDate, session.sessionCode);
            if (cfg.sessions && typeof cfg.sessions[sk] === 'number') count = Math.max(1, cfg.sessions[sk]);
            else if (typeof cfg.defaultCount === 'number') count = Math.max(1, cfg.defaultCount);
            else count = Math.max(1, defaultPerRoom);
          }
          rawNeeds.push({ room: r, session, count });
        }
      }
    }

    // A room only needs one invigilator for a given physical window, even when
    // allocated classes carry different session codes for the same period.
    const needs: Array<{ room: any; session: any; count: number }> = groupOverlappingWindows(
      rawNeeds,
      (n) => n.room.id,
      (n) => n.session.examDate,
      (n) => n.session.startTime,
      (n) => n.session.endTime,
    ).map((group) => {
      const primary = group[0];
      const startValues = group.map((g) => parseMins(g.session.startTime)).filter((v): v is number => v != null);
      const endValues = group.map((g) => parseMins(g.session.endTime)).filter((v): v is number => v != null);
      return {
        room: primary.room,
        session: {
          ...primary.session,
          startTime: startValues.length ? minsToTime(Math.min(...startValues)) : primary.session.startTime,
          endTime: endValues.length ? minsToTime(Math.max(...endValues)) : primary.session.endTime,
        },
        count: Math.max(...group.map((g) => g.count)),
      };
    });

    // Safe fallback only when we could not map any class slots: use list timetable slots for the list's class only
    if (!needs.length && list.examinationTimetable?.slots?.length) {
      const listClassId = list.examinationTimetable.classId;
      for (const r of rooms) {
        const allocClassIds = [...new Set(((r.allocations as any[]) || []).map((a) => a.classId).filter(Boolean))];
        const applies = !allocClassIds.length || allocClassIds.includes(listClassId);
        if (!applies) continue;
        for (const sl of (list.examinationTimetable.slots as any[])) {
          const key = sessionKey(sl.examDate, sessionCodeOf(sl));
          const needKey = `${r.id}|${key}`;
          if (seenNeed.has(needKey)) continue;
          seenNeed.add(needKey);
          needs.push({
            room: r,
            session: {
              examDate: toDateKey(sl.examDate),
              session: sl.session as 'MORNING' | 'AFTERNOON',
              sessionCode: sessionCodeOf(sl),
              sessionName: sessionNameOf(sl),
              startTime: sl.startTime || (sl.session === 'MORNING' ? '08:00' : '14:00'),
              endTime: sl.endTime || (sl.session === 'MORNING' ? '10:00' : '16:00'),
              courseName: sl.courseName || null,
            },
            count: Math.max(1, Number(body.defaultPerRoom || 1)),
          });
        }
      }
    }

    needs.sort((a, b) => a.session.examDate.localeCompare(b.session.examDate) || a.session.startTime.localeCompare(b.session.startTime) || a.room.roomName.localeCompare(b.room.roomName));
    if (!needs.length) {
      const roomClassNames = [...new Set(rooms.flatMap((r: any) => ((r.allocations || []) as any[]).map((a) => a.className).filter(Boolean)))];
      const ttNames = scopeTimetables.map((t: any) => `${t.className}(${(t.slots||[]).length})`).slice(0, 8).join(', ');
      throw new AppError(400, `No exam sessions found for allocated classes in this examination list. Room classes: ${roomClassNames.slice(0,8).join(', ') || 'none'}; Timetables found: ${ttNames || 'none'}. Ensure examination timetables have slots for these classes in the selected exam type.`);
    }

    const rotationMode = body.rotationMode || 'PER_SESSION';
    // Previous assignments are used to force a visible rotation: the same
    // teacher is avoided for the same room/session whenever an alternative
    // exists. Completed sessions are preserved and never re-shuffled.
    const previousAssignments = await prisma.examinationInvigilatorAssignment.findMany({
      where: { organizationId, examinationListId: list.id },
      select: {
        id: true, teacherUserId: true, teacherName: true, roomId: true, roomName: true,
        examDate: true, session: true, sessionCode: true, startTime: true, endTime: true,
      },
    });
    const previousByRoomSlot = new Map<string, Array<{ teacherUserId: string; start: number; end: number }>>();
    const previousRoomTeacherCount = new Map<string, number>();
    for (const a of previousAssignments) {
      if (isSessionEnded(a)) continue;
      const dateKey = toDateKey(a.examDate);
      const dayKey = `${a.roomId}|${dateKey}`;
      if (!previousByRoomSlot.has(dayKey)) previousByRoomSlot.set(dayKey, []);
      const [start, end] = (() => {
        const fallbackStart = a?.session === 'AFTERNOON' ? 14 * 60 : 8 * 60;
        const s = parseMins(a?.startTime) ?? fallbackStart;
        const e = parseMins(a?.endTime) ?? s + 120;
        return [s, Math.max(s + 1, e)];
      })();
      previousByRoomSlot.get(dayKey)!.push({ teacherUserId: a.teacherUserId, start, end });
      const roomTeacherKey = `${a.roomId}|${a.teacherUserId}`;
      previousRoomTeacherCount.set(roomTeacherKey, (previousRoomTeacherCount.get(roomTeacherKey) || 0) + 1);
    }
    const previousTeachersInWindow = (roomId: string, dateKey: string, window: any) => {
      const set = new Set<string>();
      const fallbackStart = window?.session === 'AFTERNOON' ? 14 * 60 : 8 * 60;
      const s = parseMins(window?.startTime) ?? fallbackStart;
      const e = parseMins(window?.endTime) ?? s + 120;
      const start = s;
      const end = Math.max(s + 1, e);
      for (const prev of previousByRoomSlot.get(`${roomId}|${dateKey}`) || []) {
        if (start < prev.end && prev.start < end) set.add(prev.teacherUserId);
      }
      return set;
    };

    // teacher load tracking and conflict avoidance per date+session
    const assignedInSlot = new Map<string, Set<string>>(); // slot -> teacherIds
    const busyIntervals = new Map<string, Map<string, Array<[number, number]>>>();
    const boundsOf = (record: any): [number, number] => {
      const fallbackStart = record?.session === 'AFTERNOON' ? 14 * 60 : 8 * 60;
      const start = parseMins(record?.startTime) ?? fallbackStart;
      const end = parseMins(record?.endTime) ?? start + 120;
      return [start, Math.max(start + 1, end)];
    };
    const addBusyInterval = (dateKey: string, teacherUserId: string, record: any) => {
      const [start, end] = boundsOf(record);
      if (!busyIntervals.has(dateKey)) busyIntervals.set(dateKey, new Map());
      const dayMap = busyIntervals.get(dateKey)!;
      if (!dayMap.has(teacherUserId)) dayMap.set(teacherUserId, []);
      dayMap.get(teacherUserId)!.push([start, end]);
    };
    const isTeacherBusyAt = (dateKey: string, teacherUserId: string, record: any) => {
      const intervals = busyIntervals.get(dateKey)?.get(teacherUserId);
      if (!intervals?.length) return false;
      const [start, end] = boundsOf(record);
      return intervals.some(([s, e]) => start < e && s < end);
    };
    const ignoredOtherListIds = [...new Set((body.ignoreOtherListIds || []).filter((id) => id && id !== list.id))];
    const otherAssignments = await prisma.examinationInvigilatorAssignment.findMany({
      where: {
        organizationId,
        examinationListId: body.ignoreOtherListBookings
          ? { in: generatedListIds }
          : ignoredOtherListIds.length
            ? { notIn: [list.id, ...ignoredOtherListIds] }
            : { not: list.id },
      },
      select: { teacherUserId: true, examDate: true, session: true, sessionCode: true, startTime: true, endTime: true },
    });
    for (const a of otherAssignments) {
      if (isSessionEnded(a)) continue;
      const slot = slotWindowKey(a);
      if (!assignedInSlot.has(slot)) assignedInSlot.set(slot, new Set());
      assignedInSlot.get(slot)!.add(a.teacherUserId);
      addBusyInterval(toDateKey(a.examDate), a.teacherUserId, a);
    }
    const teacherLoad = new Map<string, number>();
    for (const t of teachers) {
      const load = otherAssignments.reduce((n, a) => n + (!isSessionEnded(a) && a.teacherUserId === t.id ? 1 : 0), 0);
      teacherLoad.set(t.id, load);
    }
    // sticky assignments for NONE/DAILY
    const stickyByRoom = new Map<string, string[]>(); // roomId -> teacherIds
    const stickyByRoomDay = new Map<string, string[]>(); // roomId|date -> teacherIds

    const assignmentsToCreate: any[] = [];
    const unassigned: Array<{ roomName: string; date: string; session: string; sessionCode: string; needed: number; assigned: number; selected: number; available: number; busy: number }> = [];
    const completedSessionKeys = new Set<string>();
    const rotationSeed = randomBytes(6).toString('hex');

    // Capacity diagnostics: peak concurrency across real time intervals, not
    // exact window strings. Classes can have slightly different start/end
    // times for the same physical period; those still compete for teachers.
    const demandIntervals: Array<{ date: string; start: number; end: number; count: number }> = [];
    const windowKeys = new Set<string>();
    for (const need of needs) {
      if (isSessionEnded(need.session)) continue;
      windowKeys.add(slotWindowKey(need.session));
      const fallbackStart = need.session.session === 'AFTERNOON' ? 14 * 60 : 8 * 60;
      const start = parseMins(need.session.startTime) ?? fallbackStart;
      const end = Math.max(start + 1, parseMins(need.session.endTime) ?? start + 120);
      demandIntervals.push({ date: need.session.examDate, start, end, count: need.count });
    }
    const intervalsByDate = new Map<string, Array<{ start: number; end: number; count: number }>>();
    for (const interval of demandIntervals) {
      if (!intervalsByDate.has(interval.date)) intervalsByDate.set(interval.date, []);
      intervalsByDate.get(interval.date)!.push(interval);
    }
    let peakDemand = 0;
    for (const intervals of intervalsByDate.values()) {
      const events: Array<{ t: number; delta: number }> = [];
      for (const interval of intervals) {
        events.push({ t: interval.start, delta: interval.count });
        events.push({ t: interval.end, delta: -interval.count });
      }
      // Ends sort before starts at the same minute (touching windows do not overlap).
      events.sort((a, b) => a.t - b.t || a.delta - b.delta);
      let active = 0;
      for (const event of events) {
        active += event.delta;
        if (active > peakDemand) peakDemand = active;
      }
    }
    const teacherShortfall = Math.max(0, peakDemand - teachers.length);
    const capacity = {
      peakRooms: peakDemand,
      availableTeachers: teachers.length,
      shortfall: teacherShortfall,
      windows: windowKeys.size,
    };
    if (teacherShortfall > 0) {
      console.warn(`[invigilator.generate] shortfall: ${peakDemand} invigilators needed at peak but only ${teachers.length} selected (list ${list.id})`);
    }

    for (const need of needs) {
      const slot = slotWindowKey(need.session);
      if (isSessionEnded(need.session)) {
        completedSessionKeys.add(slot);
        continue;
      }
      if (!assignedInSlot.has(slot)) assignedInSlot.set(slot, new Set());
      const busy = assignedInSlot.get(slot)!;
      const roomDayKey = `${need.room.id}|${need.session.examDate}`;
      const availableBeforeAssignment = teachers.filter((teacher) =>
        !busy.has(teacher.id) && !isTeacherBusyAt(need.session.examDate, teacher.id, need.session),
      ).length;
      let preferred: string[] = [];
      if (rotationMode === 'NONE') preferred = stickyByRoom.get(need.room.id) || [];
      else if (rotationMode === 'DAILY') preferred = stickyByRoomDay.get(roomDayKey) || [];

      let assignedCount = 0;
      const pick = (t: any) => {
        assignmentsToCreate.push({
          organizationId,
          examinationTimetableId: list.examinationTimetableId ?? null,
          examinationListId: list.id,
          examinationCode: list.examinationCode || list.examinationTimetable?.examinationCode || null,
          listCode: list.listCode || null,
          roomId: need.room.id,
          roomName: need.room.roomName,
          roomNumber: need.room.roomNumber ?? null,
          examDate: atNoonUtc(need.session.examDate),
          session: need.session.session,
          sessionCode: need.session.sessionCode,
          sessionName: need.session.sessionName,
          startTime: need.session.startTime ?? null,
          endTime: need.session.endTime ?? null,
          teacherUserId: t.id,
          teacherName: t.name,
          teacherEmail: t.email ?? null,
          assignmentType: body.mode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC',
          status: 'ASSIGNED',
          updatedAt: new Date(),
        });
        busy.add(t.id);
        addBusyInterval(need.session.examDate, t.id, need.session);
        teacherLoad.set(t.id, (teacherLoad.get(t.id) || 0) + 1);
        assignedCount += 1;
      };

      // try preferred sticky teachers first (if not busy in this slot)
      for (const tid of preferred) {
        if (assignedCount >= need.count) break;
        if (busy.has(tid) || isTeacherBusyAt(need.session.examDate, tid, need.session)) continue;
        const t = teachers.find((x) => x.id === tid);
        if (t) pick(t);
      }

      const previousForRoom = previousTeachersInWindow(need.room.id, need.session.examDate, need.session);
      const candidates = teachers
        .filter((t) => !busy.has(t.id) && !isTeacherBusyAt(need.session.examDate, t.id, need.session))
        .sort((a, b) => {
          const aWasHere = previousForRoom.has(a.id) ? 1 : 0;
          const bWasHere = previousForRoom.has(b.id) ? 1 : 0;
          if (aWasHere !== bWasHere) return aWasHere - bWasHere;
          const aRoomLoad = previousRoomTeacherCount.get(`${need.room.id}|${a.id}`) || 0;
          const bRoomLoad = previousRoomTeacherCount.get(`${need.room.id}|${b.id}`) || 0;
          if (aRoomLoad !== bRoomLoad) return aRoomLoad - bRoomLoad;
          const loadDiff = (teacherLoad.get(a.id) || 0) - (teacherLoad.get(b.id) || 0);
          if (loadDiff !== 0) return loadDiff;
          // Rotate tied teachers with a per-regeneration seed so repeated
          // regenerations always produce a fresh, fair distribution.
          return stableHash(`${rotationSeed}|${slot}|${a.id}`) - stableHash(`${rotationSeed}|${slot}|${b.id}`);
        });

      // First pass: avoid the teacher who covered this exact room/session.
      for (const t of candidates) {
        if (assignedCount >= need.count) break;
        if (previousForRoom.has(t.id)) continue;
        pick(t);
      }
      // Second pass: fill any remaining slots (no alternative teacher).
      for (const t of candidates) {
        if (assignedCount >= need.count) break;
        if (busy.has(t.id)) continue;
        pick(t);
      }

      const assignedIds = assignmentsToCreate
        .filter((a) => a.roomId === need.room.id && toDateKey(a.examDate) === need.session.examDate)
        .map((a) => a.teacherUserId);
      if (rotationMode === 'NONE') stickyByRoom.set(need.room.id, [...new Set(assignedIds)]);
      if (rotationMode === 'DAILY') stickyByRoomDay.set(roomDayKey, [...new Set(assignedIds)]);

      if (assignedCount < need.count) {
        unassigned.push({
          roomName: need.room.roomName,
          date: need.session.examDate,
          session: need.session.sessionName,
          sessionCode: need.session.sessionCode,
          needed: need.count,
          assigned: assignedCount,
          selected: teachers.length,
          available: availableBeforeAssignment,
          busy: Math.max(0, teachers.length - availableBeforeAssignment),
        });
      }
    }

    const replaceAssignmentIds = previousAssignments.filter((a) => !isSessionEnded(a)).map((a) => a.id);

    await prisma.$transaction(async (tx) => {
      if (replaceAssignmentIds.length) {
        const idChunk = 400;
        for (let i = 0; i < replaceAssignmentIds.length; i += idChunk) {
          await tx.examinationInvigilatorAssignment.deleteMany({ where: { id: { in: replaceAssignmentIds.slice(i, i + idChunk) } } });
        }
      }
      const chunk = 200;
      for (let i = 0; i < assignmentsToCreate.length; i += chunk) {
        await tx.examinationInvigilatorAssignment.createMany({ data: assignmentsToCreate.slice(i, i + chunk) });
      }
    });

    const results = await prisma.examinationInvigilatorAssignment.findMany({
      where: { organizationId, examinationListId: list.id },
      orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }, { roomName: 'asc' }, { teacherName: 'asc' }],
    });

    try {
      const prevTeacherIds = [...new Set(previousAssignments.map((a) => a.teacherUserId))];
      const newTeacherIds = [...new Set(results.map((a) => a.teacherUserId))];
      const prevSet = new Set(prevTeacherIds);
      const newSet = new Set(newTeacherIds);
      const addedTeacherIds = newTeacherIds.filter((id) => !prevSet.has(id));
      const removedTeacherIds = prevTeacherIds.filter((id) => !newSet.has(id));
      const prevRoomKeys = new Set(previousAssignments.map((a) => `${a.roomId}|${toDateKey(a.examDate)}|${a.sessionCode}|${a.teacherUserId}`));
      const newRoomKeys = new Set(results.map((a) => `${a.roomId}|${toDateKey(a.examDate)}|${a.sessionCode}|${a.teacherUserId}`));
      let changedRoomCount = 0;
      for (const k of prevRoomKeys) if (!newRoomKeys.has(k)) changedRoomCount += 1;
      for (const k of newRoomKeys) if (!prevRoomKeys.has(k)) changedRoomCount += 1;
      const dateSet = new Set(results.map((a) => toDateKey(a.examDate)));
      const sessionSet = new Set(results.map((a) => `${toDateKey(a.examDate)}|${a.sessionCode}`));
      const teacherNameById = new Map<string, string>();
      for (const t of teachers) teacherNameById.set(t.id, t.name);
      for (const a of previousAssignments) if (!teacherNameById.has(a.teacherUserId)) teacherNameById.set(a.teacherUserId, a.teacherName);
      await (prisma as any).examinationInvigilatorRegenerationLog.create({
        data: {
          organizationId,
          examinationTypeId: list.examinationTypeId || list.examinationTimetable?.examinationTypeId || null,
          examinationTypeName: list.examinationType?.name || null,
          examinationListIds: [list.id],
          examinationListNames: [list.examinationName || list.name || list.listCode || 'Examination List'],
          academicYear: list.academicYear,
          term: list.term,
          performedByUserId: body.performedBy?.id || null,
          performedByName: body.performedBy?.name || null,
          selectedTeacherIds: teacherIds,
          selectedTeacherNames: teacherIds.map((id) => teacherNameById.get(id) || id),
          previousTeacherIds: prevTeacherIds,
          previousTeacherNames: prevTeacherIds.map((id) => teacherNameById.get(id) || id),
          newTeacherIds,
          newTeacherNames: newTeacherIds.map((id) => teacherNameById.get(id) || id),
          addedTeacherIds,
          removedTeacherIds,
          changedRoomCount,
          totalRooms: rooms.length,
          totalSessions: sessionSet.size,
          totalExamDates: dateSet.size,
          selectedTeachers: teacherIds.length,
          availableTeachers: teachers.length,
          unassignedRooms: unassigned.length,
          summary: {
            created: assignmentsToCreate.length,
            replacedAssignments: replaceAssignmentIds.length,
            preservedCompletedSessions: completedSessionKeys.size,
            completedSessions: completedSessionKeys.size,
            unassigned: unassigned.length,
            addedTeachers: addedTeacherIds.length,
            removedTeachers: removedTeacherIds.length,
            peakDemand: capacity.peakRooms,
            teacherShortfall: capacity.shortfall,
          },
        },
      });
    } catch (e) {
      console.error('[invigilator.regenerationLog] failed', e);
    }

    return {
      created: assignmentsToCreate.length,
      unassigned,
      assignments: results,
      capacity,
      skippedCompletedSessions: completedSessionKeys.size,
      preservedCompletedAssignments: previousAssignments.filter((a) => isSessionEnded(a)).length,
      classesWithoutTimetable: [...classesWithoutTimetable].sort(),
      roomsUsingListTimetable: [...roomsUsingListTimetable].sort(),
    };
  }

  async listAssignments(organizationId: string, examinationListId: string) {
    return prisma.examinationInvigilatorAssignment.findMany({
      where: { organizationId, examinationListId },
      orderBy: [{ examDate: 'asc' }, { startTime: 'asc' }, { sessionCode: 'asc' }, { roomName: 'asc' }, { teacherName: 'asc' }],
    });
  }

  async updateAssignment(organizationId: string, id: string, body: { teacherUserId?: string; status?: string; roomId?: string; examDate?: string; session?: 'MORNING' | 'AFTERNOON'; sessionCode?: string }) {
    const existing = await prisma.examinationInvigilatorAssignment.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppError(404, 'Assignment not found');
    const list = await prisma.examinationList.findFirst({
      where: { id: existing.examinationListId, organizationId },
      include: { rooms: true, examinationTimetable: { include: { slots: true } } },
    });
    if (!list) throw new AppError(404, 'Examination list not found');

    const targetTeacherId = body.teacherUserId || existing.teacherUserId;
    const targetRoomId = body.roomId || existing.roomId;
    const targetSessionCode = body.sessionCode || body.session || existing.sessionCode;
    const targetDate = body.examDate ? atNoonUtc(body.examDate) : existing.examDate;
    const targetDateKey = toDateKey(targetDate);
    const targetSessionInfo = deriveSessions(list).find((s: any) => s.examDate === targetDateKey && s.sessionCode === targetSessionCode);
    if (!targetSessionInfo) throw new AppError(404, 'Target examination session not found');

    const room = list.rooms.find((r) => r.id === targetRoomId);
    if (!room) throw new AppError(404, 'Room not found');

    const teachers = await getTeachers(organizationId);
    const t = teachers.find((x: any) => x.id === targetTeacherId);
    if (!t) throw new AppError(404, 'Teacher not found');

    const conflict = await prisma.examinationInvigilatorAssignment.findFirst({
      where: {
        organizationId,
        examinationListId: existing.examinationListId,
        examDate: targetDate,
        sessionCode: targetSessionCode,
        teacherUserId: targetTeacherId,
        NOT: { id: existing.id },
      },
    });
    if (conflict) throw new AppError(409, 'Selected teacher is already assigned to another room in this session');

    const dup = await prisma.examinationInvigilatorAssignment.findFirst({
      where: {
        organizationId,
        examinationListId: existing.examinationListId,
        roomId: room.id,
        examDate: targetDate,
        sessionCode: targetSessionCode,
        teacherUserId: targetTeacherId,
        NOT: { id: existing.id },
      },
    });
    if (dup) throw new AppError(409, 'Teacher already assigned to this room/session');

    const data: any = {
      teacherUserId: t.id,
      teacherName: t.name,
      teacherEmail: t.email ?? null,
      roomId: room.id,
      roomName: room.roomName,
      roomNumber: room.roomNumber ?? null,
      examDate: targetDate,
      session: targetSessionInfo.session,
      sessionCode: targetSessionInfo.sessionCode,
      sessionName: targetSessionInfo.sessionName,
      startTime: targetSessionInfo.startTime ?? null,
      endTime: targetSessionInfo.endTime ?? null,
      assignmentType: 'MANUAL',
    };
    if (body.status && ['ASSIGNED', 'PENDING', 'CHECKED_IN', 'REPLACED'].includes(body.status)) data.status = body.status;
    else data.status = 'ASSIGNED';

    return prisma.examinationInvigilatorAssignment.update({ where: { id: existing.id }, data });
  }

  async availableTeachersForSlot(organizationId: string, params: { examinationListId: string; examDate: string; session?: 'MORNING' | 'AFTERNOON'; sessionCode?: string }) {
    const sessionCode = params.sessionCode || params.session;
    if (!params.examinationListId || !params.examDate || !sessionCode) throw new AppError(400, 'examinationListId, examDate and sessionCode are required');
    const date = atNoonUtc(params.examDate);
    const [teachers, busy] = await Promise.all([
      getTeachers(organizationId),
      prisma.examinationInvigilatorAssignment.findMany({
        where: { organizationId, examDate: date, sessionCode },
        select: { teacherUserId: true },
      }),
    ]);
    const busySet = new Set(busy.map((b) => b.teacherUserId));
    return teachers.filter((t: any) => t.active && !busySet.has(t.id)).map((t: any) => ({ id: t.id, name: t.name, email: t.email }));
  }

  async addAssignment(organizationId: string, body: { examinationListId: string; roomId: string; examDate: string; session?: 'MORNING' | 'AFTERNOON'; sessionCode?: string; teacherUserId: string }) {
    const { examinationListId, roomId, examDate, session, sessionCode: requestedSessionCode, teacherUserId } = body || ({} as any);
    const sessionCode = requestedSessionCode || session;
    if (!examinationListId || !roomId || !examDate || !sessionCode || !teacherUserId) throw new AppError(400, 'examinationListId, roomId, examDate, sessionCode and teacherUserId are required');
    const list = await prisma.examinationList.findFirst({
      where: { id: examinationListId, organizationId },
      include: { rooms: true, examinationTimetable: { include: { slots: true } } },
    });
    if (!list) throw new AppError(404, 'Examination list not found');
    if (list.status === 'PUBLISHED') {
      // allow operational assignment updates? keep consistent with update - permit
    }
    const room = list.rooms.find((r) => r.id === roomId);
    if (!room) throw new AppError(404, 'Room not found in this examination list');

    const date = atNoonUtc(examDate);
    const busyAny = await prisma.examinationInvigilatorAssignment.findFirst({
      where: { organizationId, examDate: date, sessionCode, teacherUserId },
    });
    if (busyAny) throw new AppError(409, 'Teacher is already assigned to another room in this session');

    const teachers = await getTeachers(organizationId);
    const teacher = teachers.find((t: any) => t.id === teacherUserId);
    if (!teacher) throw new AppError(404, 'Teacher not found');

    const dup = await prisma.examinationInvigilatorAssignment.findFirst({
      where: { examinationListId, roomId, examDate: date, sessionCode, teacherUserId },
    });
    if (dup) throw new AppError(409, 'Teacher already assigned to this room/session');

    const sessionInfo = deriveSessions(list).find((s: any) => s.examDate === toDateKey(examDate) && s.sessionCode === sessionCode);
    if (!sessionInfo) throw new AppError(404, 'Examination session not found');
    return prisma.examinationInvigilatorAssignment.create({
      data: {
        organizationId,
        examinationTimetableId: list.examinationTimetableId ?? null,
        examinationListId: list.id,
        examinationCode: list.examinationCode || list.examinationTimetable?.examinationCode || null,
        listCode: list.listCode || null,
        roomId: room.id,
        roomName: room.roomName,
        roomNumber: room.roomNumber ?? null,
        examDate: date,
        session: sessionInfo.session,
        sessionCode: sessionInfo.sessionCode,
        sessionName: sessionInfo.sessionName,
        startTime: sessionInfo?.startTime ?? null,
        endTime: sessionInfo?.endTime ?? null,
        teacherUserId: teacher.id,
        teacherName: teacher.name,
        teacherEmail: teacher.email ?? null,
        assignmentType: 'MANUAL',
        status: 'ASSIGNED',
      },
    });
  }

  async clearAssignments(organizationId: string, params: { examinationListId?: string; examinationTypeId?: string }) {
    if (!params.examinationListId && !params.examinationTypeId) throw new AppError(400, 'examinationListId or examinationTypeId is required');
    let where: any = { organizationId };
    if (params.examinationListId) where.examinationListId = params.examinationListId;
    else if (params.examinationTypeId) {
      const lists = await prisma.examinationList.findMany({ where: { organizationId, examinationTypeId: params.examinationTypeId }, select: { id: true } });
      where.examinationListId = { in: lists.map((l) => l.id) };
    }
    const res = await prisma.examinationInvigilatorAssignment.deleteMany({ where });
    return { deleted: res.count };
  }

  async deleteAssignment(organizationId: string, id: string) {
    const existing = await prisma.examinationInvigilatorAssignment.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppError(404, 'Assignment not found');
    await prisma.examinationInvigilatorAssignment.delete({ where: { id } });
    return { id };
  }

  async getExamAttendance(organizationId: string, params: { examinationListId: string; roomId: string; examDate: string; session?: 'MORNING'|'AFTERNOON'; sessionCode?: string }) {
    const { examinationListId, roomId, examDate, session: requestedSession, sessionCode: requestedSessionCode } = params;
    if (!examinationListId || !roomId || !examDate || (!requestedSession && !requestedSessionCode)) throw new AppError(400, 'examinationListId, roomId, examDate and sessionCode are required');
    const list = await prisma.examinationList.findFirst({ where: { id: examinationListId, organizationId }, include: { rooms: { include: { allocations: { orderBy: [{ className: 'asc' }, { studentName: 'asc' }] } } }, examinationTimetable: { include: { slots: true } } } });
    if (!list) throw new AppError(404, 'Examination list not found');
    const room = (list.rooms || []).find((r: any) => r.id === roomId);
    if (!room) throw new AppError(404, 'Room not found');
    const sessionCtx = resolveSessionContext(list, examDate, requestedSession, requestedSessionCode);
    const { dateKey, session, sessionCode, sessionName, startTime, endTime } = sessionCtx;
    const examDateValue = atNoonUtc(dateKey);

    const [existing, issues] = await Promise.all([
      prisma.examinationAttendance.findMany({ where: { organizationId, examinationListId, roomId, examDate: examDateValue, sessionCode } }),
      prisma.examinationAttendanceIssue.findMany({
        where: { organizationId, examinationListId, roomId, examDate: examDateValue, sessionCode },
        orderBy: { reportedAt: 'desc' },
      }),
    ]);
    const byStudent = new Map(existing.map((r: any) => [r.studentId, r]));
    const issuesByStudent = new Map<string, any[]>();
    for (const issue of issues) {
      const listForStudent = issuesByStudent.get(issue.studentId) || [];
      listForStudent.push(issue);
      issuesByStudent.set(issue.studentId, listForStudent);
    }
    const students = ((room as any).allocations || []).map((a: any) => {
      const rec = byStudent.get(a.studentId);
      const studentIssues = issuesByStudent.get(a.studentId) || [];
      return {
        studentId: a.studentId,
        studentCode: a.studentCode || null,
        studentName: a.studentName,
        classId: a.classId,
        className: a.className,
        status: rec?.status || null,
        markedAt: rec?.markedAt || null,
        markedByName: rec?.markedByName || null,
        notes: rec?.notes || null,
        issues: studentIssues,
        issueCount: studentIssues.length,
        hasIssue: studentIssues.length > 0,
      };
    });
    return {
      examinationListId,
      roomId,
      roomName: room.roomName,
      roomNumber: (room as any).roomNumber || null,
      listCode: (list as any).listCode || null,
      examinationName: (list as any).examinationName || null,
      examDate: dateKey,
      session,
      sessionCode,
      sessionName,
      startTime,
      endTime,
      students,
      issues,
    };
  }

  async reportExamAttendanceIssue(
    organizationId: string,
    reporter: { id?: string; name?: string; role?: string | null },
    body: {
      examinationListId: string;
      roomId: string;
      examDate: string;
      session?: 'MORNING' | 'AFTERNOON';
      sessionCode?: string;
      studentId: string;
      issueDescription: string;
    },
  ) {
    const { examinationListId, roomId, examDate, session: requestedSession, sessionCode: requestedSessionCode, studentId } = body || ({} as any);
    const issueDescription = String(body?.issueDescription || '').trim();
    if (!examinationListId || !roomId || !examDate || !studentId) {
      throw new AppError(400, 'examinationListId, roomId, examDate and studentId are required');
    }
    if (!requestedSession && !requestedSessionCode) throw new AppError(400, 'sessionCode is required');
    if (!issueDescription) throw new AppError(400, 'Issue description is required');

    const list = await prisma.examinationList.findFirst({
      where: { id: examinationListId, organizationId },
      include: { rooms: { include: { allocations: true } }, examinationTimetable: { include: { slots: true } } },
    });
    if (!list) throw new AppError(404, 'Examination list not found');
    const room = (list.rooms || []).find((r: any) => r.id === roomId);
    if (!room) throw new AppError(404, 'Room not found');
    const alloc = ((room as any).allocations || []).find((a: any) => a.studentId === studentId);
    if (!alloc) throw new AppError(404, 'Student is not allocated to this examination room');

    const sessionCtx = resolveSessionContext(list, examDate, requestedSession, requestedSessionCode);
    return prisma.examinationAttendanceIssue.create({
      data: {
        organizationId,
        examinationListId,
        roomId,
        roomName: room.roomName,
        roomNumber: (room as any).roomNumber || null,
        listCode: (list as any).listCode || null,
        studentId,
        studentCode: alloc.studentCode || null,
        studentName: alloc.studentName || 'Student',
        classId: alloc.classId || null,
        className: alloc.className || null,
        examDate: atNoonUtc(sessionCtx.dateKey),
        session: sessionCtx.session,
        sessionCode: sessionCtx.sessionCode,
        sessionName: sessionCtx.sessionName,
        issueDescription,
        reportedByUserId: reporter?.id || null,
        reportedByName: reporter?.name || null,
        reportedByRole: reporter?.role || null,
      },
    });
  }

  async listExamAttendanceIssues(organizationId: string, query: any = {}) {
    const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || '20'), 10) || 20));
    const where: any = { organizationId };
    if (query.examinationListId) where.examinationListId = String(query.examinationListId);
    if (query.examinationTypeId) {
      const lists = await prisma.examinationList.findMany({ where: { organizationId, examinationTypeId: String(query.examinationTypeId) }, select: { id: true } });
      where.examinationListId = { in: lists.map((l) => l.id) };
    }
    if (query.roomId) where.roomId = String(query.roomId);
    if (query.studentId) where.studentId = String(query.studentId);
    if (query.status && ['PENDING', 'UNDER_REVIEW', 'RESOLVED'].includes(String(query.status))) where.status = String(query.status);
    if (query.examDate) where.examDate = atNoonUtc(toDateKey(query.examDate));
    if (query.sessionCode) where.sessionCode = String(query.sessionCode);
    else if (query.session && ['MORNING', 'AFTERNOON'].includes(String(query.session))) where.session = String(query.session);
    if (query.search) {
      const q = String(query.search).trim();
      if (q) {
        where.OR = [
          { studentName: { contains: q, mode: 'insensitive' } },
          { studentCode: { contains: q, mode: 'insensitive' } },
          { className: { contains: q, mode: 'insensitive' } },
          { issueDescription: { contains: q, mode: 'insensitive' } },
          { reportedByName: { contains: q, mode: 'insensitive' } },
          { roomName: { contains: q, mode: 'insensitive' } },
        ];
      }
    }

    const [total, rows, grouped, roomRows, sessionRows] = await Promise.all([
      prisma.examinationAttendanceIssue.count({ where }),
      prisma.examinationAttendanceIssue.findMany({
        where,
        orderBy: [{ reportedAt: 'desc' }, { studentName: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.examinationAttendanceIssue.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.examinationListRoom.findMany({
        where: { list: { organizationId, ...(query.examinationListId ? { id: String(query.examinationListId) } : {}) } },
        select: { id: true, roomName: true, roomNumber: true },
        orderBy: { roomName: 'asc' },
      }),
      prisma.examinationAttendanceIssue.findMany({
        where: { organizationId, ...(query.examinationListId ? { examinationListId: String(query.examinationListId) } : {}) },
        select: { examDate: true, session: true, sessionCode: true, sessionName: true },
        distinct: ['examDate', 'sessionCode'],
        orderBy: [{ examDate: 'desc' }, { sessionCode: 'asc' }],
      }),
    ]);

    const stats = { total, pending: 0, underReview: 0, resolved: 0 };
    for (const g of grouped as any[]) {
      const c = g._count?._all || 0;
      if (g.status === 'PENDING') stats.pending = c;
      if (g.status === 'UNDER_REVIEW') stats.underReview = c;
      if (g.status === 'RESOLVED') stats.resolved = c;
    }
    const roomMap = new Map<string, any>();
    for (const r of roomRows as any[]) if (!roomMap.has(r.id)) roomMap.set(r.id, r);
    const sessionMap = new Map<string, any>();
    for (const s of sessionRows as any[]) {
      const key = `${toDateKey(s.examDate)}|${s.sessionCode}`;
      if (!sessionMap.has(key)) sessionMap.set(key, { examDate: toDateKey(s.examDate), session: s.session, sessionCode: s.sessionCode, sessionName: s.sessionName });
    }

    return {
      rows,
      stats,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      filters: { rooms: [...roomMap.values()], sessions: [...sessionMap.values()] },
    };
  }

  async markExamAttendance(
    organizationId: string,
    actor: { id?: string; name?: string; role?: string | null; canManualOverride?: boolean },
    body: {
      examinationListId: string;
      roomId: string;
      examDate: string;
      session?: 'MORNING'|'AFTERNOON';
      sessionCode?: string;
      records: Array<{ studentId: string; status: 'PRESENT'|'ABSENT'|'LATE'|'EXCUSED'; notes?: string }>;
      manualAttendance?: boolean;
      reason?: string;
      recordedAt?: string;
    },
  ) {
    const { examinationListId, roomId, examDate, session: requestedSession, sessionCode: requestedSessionCode, records } = body || ({} as any);
    if (!examinationListId || !roomId || !examDate || (!requestedSession && !requestedSessionCode)) throw new AppError(400, 'examinationListId, roomId, examDate and sessionCode are required');
    if (!Array.isArray(records)) throw new AppError(400, 'records array is required');
    const list = await prisma.examinationList.findFirst({ where: { id: examinationListId, organizationId }, include: { rooms: { include: { allocations: true } }, examinationTimetable: { include: { slots: true } } } });
    if (!list) throw new AppError(404, 'Examination list not found');
    const room = (list.rooms || []).find((r: any) => r.id === roomId);
    if (!room) throw new AppError(404, 'Room not found');
    const sessionCtx = resolveSessionContext(list, examDate, requestedSession, requestedSessionCode);
    const { dateKey, session, sessionCode, sessionName, startTime, endTime } = sessionCtx;

    const manual = !!body.manualAttendance;
    if (manual && !actor?.canManualOverride) {
      throw new AppError(403, 'You do not have permission to take manual examination attendance');
    }
    const manualReason = String(body.reason || '').trim();
    if (manual && !manualReason) {
      throw new AppError(400, 'A reason is required for manual examination attendance');
    }

    // Regular invigilators are limited to the live exam window. Authorized
    // DOS/admin users may bypass it through the audited manual flow.
    // Use Rwanda (Africa/Kigali) time so exam windows match the timetable.
    const kigaliNow = kigaliNowParts(new Date());
    const [sh, sm] = String(startTime).split(':').map(Number);
    const [eh, em] = String(endTime).split(':').map(Number);
    const startMins = (sh || 0) * 60 + (sm || 0);
    const endMins = (eh || 0) * 60 + (em || 0);
    const outsideWindow = kigaliNow.dateKey !== dateKey || kigaliNow.minutes < startMins || kigaliNow.minutes > endMins;
    if (outsideWindow && !manual) {
      throw new AppError(400, `Attendance can only be marked during the exam time window (${dateKey} ${startTime}-${endTime} CAT/Rwanda)`);
    }

    const allowed = new Set(((room as any).allocations || []).map((a: any) => a.studentId));
    const validStudentIds = records.map((r) => r.studentId).filter((id) => allowed.has(id));
    const previousRows = validStudentIds.length
      ? await prisma.examinationAttendance.findMany({
          where: { organizationId, examinationListId, roomId, examDate: atNoonUtc(dateKey), sessionCode, studentId: { in: validStudentIds } },
        })
      : [];
    const previousByStudent = new Map(previousRows.map((r: any) => [r.studentId, r]));
    const nowDate = new Date();
    // Offline submissions are replayed later; keep the original recording time
    // (Kigali-safe ISO string) so the register reflects when attendance was taken.
    const requestedRecordedAt = body?.recordedAt ? new Date(body.recordedAt) : null;
    const markedAt = requestedRecordedAt && !Number.isNaN(requestedRecordedAt.getTime()) ? requestedRecordedAt : nowDate;
    const ops = [] as any[];
    const auditRows = [] as any[];

    for (const rec of records) {
      if (!allowed.has(rec.studentId)) continue;
      const alloc = ((room as any).allocations || []).find((a: any) => a.studentId === rec.studentId);
      const status = ['PRESENT','ABSENT','LATE','EXCUSED'].includes(rec.status) ? rec.status : 'PRESENT';
      const previous = previousByStudent.get(rec.studentId);
      ops.push(prisma.examinationAttendance.upsert({
        where: { examinationListId_roomId_examDate_sessionCode_studentId: { examinationListId, roomId, examDate: atNoonUtc(dateKey), sessionCode, studentId: rec.studentId } },
        update: { status: status as any, sessionName, notes: rec.notes || null, markedByUserId: actor?.id || null, markedByName: actor?.name || null, markedAt },
        create: { organizationId, examinationListId, roomId, studentId: rec.studentId, studentCode: alloc?.studentCode || null, studentName: alloc?.studentName || 'Student', classId: alloc?.classId || null, className: alloc?.className || null, examDate: atNoonUtc(dateKey), session, sessionCode, sessionName, status: status as any, markedByUserId: actor?.id || null, markedByName: actor?.name || null, markedAt, notes: rec.notes || null },
      }));

      const changed = !previous || previous.status !== status;
      if (manual || changed) {
        auditRows.push({
          organizationId,
          examinationListId,
          roomId,
          studentId: rec.studentId,
          studentName: alloc?.studentName || previous?.studentName || 'Student',
          examDate: atNoonUtc(dateKey),
          session,
          sessionCode,
          previousStatus: previous?.status || null,
          newStatus: status,
          actionType: manual ? (outsideWindow ? 'DOS_OVERRIDE' : 'MANUAL_MARK') : 'CORRECTION',
          reason: manual ? manualReason : 'Attendance corrected',
          performedByUserId: actor?.id || null,
          performedByName: actor?.name || null,
          performedByRole: actor?.role || null,
          performedAt: nowDate,
        });
      }
    }
    if (ops.length) await prisma.$transaction(ops);
    if (auditRows.length) await prisma.examinationAttendanceAuditLog.createMany({ data: auditRows });
    return this.getExamAttendance(organizationId, { examinationListId, roomId, examDate: dateKey, session, sessionCode });
  }

  async listExamAttendance(organizationId: string, query: any = {}) {
    const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || '20'), 10) || 20));
    const where: any = { organizationId };
    if (query.term) where.examinationList = { ...(where.examinationList || {}), term: String(query.term) };
    if (query.academicYear) where.examinationList = { ...(where.examinationList || {}), academicYear: String(query.academicYear) };
    if (query.examinationTypeId) where.examinationList = { ...(where.examinationList || {}), examinationTypeId: String(query.examinationTypeId) };
    if (query.roomId) where.roomId = String(query.roomId);
    if (query.classId) where.classId = String(query.classId);
    if (query.className) where.className = { contains: String(query.className), mode: 'insensitive' };
    if (query.stream) where.className = { contains: String(query.stream), mode: 'insensitive' };
    if (query.status && ['PRESENT','ABSENT','LATE','EXCUSED'].includes(String(query.status))) where.status = String(query.status);
    if (query.search) {
      const q = String(query.search).trim();
      if (q) where.OR = [
        { studentName: { contains: q, mode: 'insensitive' } },
        { studentCode: { contains: q, mode: 'insensitive' } },
        { className: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (query.examDate) where.examDate = atNoonUtc(toDateKey(query.examDate));
    if (query.sessionCode) where.sessionCode = String(query.sessionCode);
    else if (query.session && ['MORNING','AFTERNOON'].includes(String(query.session))) where.session = String(query.session);

    const [total, rows, grouped, roomRows, classRows] = await Promise.all([
      prisma.examinationAttendance.count({ where }),
      prisma.examinationAttendance.findMany({
        where,
        include: {
          room: { select: { id: true, roomName: true, roomNumber: true } },
          examinationList: { select: { id: true, listCode: true, examinationName: true, academicYear: true, term: true, examinationTypeId: true, examinationType: { select: { id: true, name: true } } } },
        },
        orderBy: [{ examDate: 'desc' }, { sessionCode: 'asc' }, { className: 'asc' }, { studentName: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.examinationAttendance.groupBy({ by: ['status'], where, _count: { _all: true } }),
      prisma.examinationListRoom.findMany({ where: { list: { organizationId } }, select: { id: true, roomName: true, roomNumber: true, list: { select: { academicYear: true, term: true, examinationTypeId: true } } }, orderBy: { roomName: 'asc' } }),
      prisma.examinationListClass.findMany({ where: { list: { organizationId } }, select: { classId: true, className: true, list: { select: { academicYear: true, term: true, examinationTypeId: true } } }, orderBy: { className: 'asc' } }),
    ]);

    const stats = { total: 0, present: 0, absent: 0, late: 0, excused: 0 };
    for (const g of grouped as any[]) {
      const c = g._count?._all || 0;
      stats.total += c;
      if (g.status === 'PRESENT') stats.present = c;
      if (g.status === 'ABSENT') stats.absent = c;
      if (g.status === 'LATE') stats.late = c;
      if (g.status === 'EXCUSED') stats.excused = c;
    }
    // dedupe filter options
    const roomMap = new Map<string, any>();
    for (const r of roomRows as any[]) {
      if (!roomMap.has(r.id)) roomMap.set(r.id, { id: r.id, roomName: r.roomName, roomNumber: r.roomNumber });
    }
    const classMap = new Map<string, any>();
    for (const c of classRows as any[]) {
      const k = c.classId || c.className;
      if (!classMap.has(k)) classMap.set(k, { id: c.classId, name: c.className });
    }

    return {
      rows,
      stats,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
      filters: { rooms: [...roomMap.values()], classes: [...classMap.values()] },
    };
  }

  async teacherAssignments(organizationId: string, teacherUserId: string, query?: { date?: string; examinationListId?: string }) {
    const where: any = { organizationId, teacherUserId };
    if (query?.examinationListId) where.examinationListId = query.examinationListId;
    if (query?.date) {
      const d = toDateKey(query.date);
      where.examDate = atNoonUtc(d);
    }
    const rows = await prisma.examinationInvigilatorAssignment.findMany({
      where,
      include: {
        examinationList: {
          include: {
            rooms: { include: { allocations: { orderBy: [{ className: 'asc' }, { studentName: 'asc' }] } } },
            examinationTimetable: { include: { slots: true } },
          },
        },
        room: { include: { allocations: { orderBy: [{ className: 'asc' }, { studentName: 'asc' }] } } },
      },
      orderBy: [{ examDate: 'asc' }, { session: 'asc' }, { roomName: 'asc' }],
    });
    if (!rows.length) return rows;
    const or = rows.map((r) => ({
      examinationListId: r.examinationListId,
      roomId: r.roomId,
      examDate: r.examDate,
      sessionCode: r.sessionCode,
    }));
    const siblings = await prisma.examinationInvigilatorAssignment.findMany({
      where: { organizationId, OR: or },
      select: { id: true, examinationListId: true, roomId: true, examDate: true, session: true, sessionCode: true, sessionName: true, teacherUserId: true, teacherName: true, teacherEmail: true, status: true },
    });
    const sibMap = new Map<string, typeof siblings>();
    for (const s of siblings) {
      const k = `${s.examinationListId}|${s.roomId}|${toDateKey(s.examDate)}|${s.sessionCode}`;
      if (!sibMap.has(k)) sibMap.set(k, [] as any);
      sibMap.get(k)!.push(s);
    }

    // Resolve exam slots per assignment for all classes in the room (handles multi-class/type-wide lists).
    const listCtx = new Map<string, { year: string; term: string; examTypeId: string | null }>();
    for (const r of rows) {
      const l: any = r.examinationList;
      if (l?.id) listCtx.set(l.id, { year: l.academicYear, term: l.term, examTypeId: l.examinationTypeId || null });
    }
    const ctxKeys = [...new Set([...listCtx.values()].map((c) => `${c.year}|||${c.term}|||${c.examTypeId || ''}`))];
    const timetableRows: any[] = [];
    for (const ck of ctxKeys) {
      const [year, term, examTypeId] = ck.split('|||');
      const whereT: any = { organizationId, academicYear: year, term };
      if (examTypeId) whereT.examinationTypeId = examTypeId;
      const tts = await prisma.classExaminationTimetable.findMany({
        where: whereT,
        include: { slots: true },
      });
      timetableRows.push(...tts);
    }

    const norm = (v: any) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const base = (v: any) => norm(v).replace(/\s+[a-z0-9]+$/i, '').trim();

    return rows.map((r) => {
      const k = `${r.examinationListId}|${r.roomId}|${toDateKey(r.examDate)}|${r.sessionCode}`;
      const dk = toDateKey(r.examDate);
      const roomAlloc = (r.room?.allocations || (r.examinationList as any)?.rooms?.find((rm: any) => rm.id === r.roomId)?.allocations || []) as any[];
      const classKeys = [...new Set(roomAlloc.map((a) => `${a.classId || ''}|||${a.className || ''}`))];
      const ctx = listCtx.get(r.examinationListId);
      const relevantSlots = timetableRows
        .filter((t) => !ctx || (t.academicYear === ctx.year && t.term === ctx.term && (!ctx.examTypeId || t.examinationTypeId === ctx.examTypeId)))
        .flatMap((t) => (t.slots || []).map((sl: any) => ({ ...sl, __ttClassId: t.classId, __ttClassName: t.className })))
        .filter((sl: any) => toDateKey(sl.examDate) === dk && sessionCodeOf(sl) === r.sessionCode);

      const examSlots = classKeys.map((ck) => {
        const [classId, className] = ck.split('|||');
        const cn = norm(className); const cb = base(className);
        const match = relevantSlots.find((sl: any) => {
          const sn = norm(sl.className || sl.__ttClassName);
          const sb = base(sl.className || sl.__ttClassName);
          const sid = sl.classId || sl.__ttClassId;
          return (classId && sid && classId === sid) || (cn && (sn === cn || sn === cb || sb === cb || sb === cn));
        }) || (relevantSlots.length === 1 ? relevantSlots[0] : null);
        return {
          classId: classId || null,
          className: className || null,
          courseName: match?.courseName || null,
          startTime: match?.startTime || r.startTime || null,
          endTime: match?.endTime || r.endTime || null,
        };
      });

      return { ...r, sessionName: r.sessionName || (r.session === 'MORNING' ? 'Morning' : 'Afternoon'), coInvigilators: sibMap.get(k) || [], examSlots };
    });
  }
}

export const examinationInvigilatorService = new ExaminationInvigilatorService();
