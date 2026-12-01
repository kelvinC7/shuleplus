import { AppError } from '../middleware/error.middleware';

export type ExaminationAllocationSettings = {
  /**
   * Maximum students from the same class/stream that may be placed in one room
   * when mixing classes. Must be >= 1. Room capacity still applies.
   */
  maxSameClassPerRoom: number;
  /**
   * Maximum number of distinct classes/streams allowed in one room.
   * 0 or null means no limit (only capacity and same-class limit apply).
   */
  maxClassesPerRoom: number | null;
  /** Default distribution method used by Generate Examination Lists wizard. */
  defaultDistributionMethod: 'KEEP_CLASS' | 'MIX_CLASSES';
};

export const DEFAULT_EXAMINATION_ALLOCATION_SETTINGS: ExaminationAllocationSettings = {
  maxSameClassPerRoom: 50,
  maxClassesPerRoom: null,
  defaultDistributionMethod: 'MIX_CLASSES',
};

export function parseExaminationAllocationSettings(raw: unknown): ExaminationAllocationSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_EXAMINATION_ALLOCATION_SETTINGS };
  const o = raw as Record<string, unknown>;
  const maxSameClassPerRoom = Number(o.maxSameClassPerRoom);
  const rawMaxClasses = o.maxClassesPerRoom;
  const maxClassesPerRoom =
    rawMaxClasses === null || rawMaxClasses === '' || rawMaxClasses === undefined
      ? null
      : Number.isFinite(Number(rawMaxClasses)) && Number(rawMaxClasses) >= 1
        ? Math.floor(Number(rawMaxClasses))
        : null;
  const defaultDistributionMethod = o.defaultDistributionMethod === 'KEEP_CLASS' ? 'KEEP_CLASS' : 'MIX_CLASSES';
  return {
    maxSameClassPerRoom:
      Number.isFinite(maxSameClassPerRoom) && maxSameClassPerRoom >= 1
        ? Math.floor(maxSameClassPerRoom)
        : DEFAULT_EXAMINATION_ALLOCATION_SETTINGS.maxSameClassPerRoom,
    maxClassesPerRoom,
    defaultDistributionMethod,
  };
}

export function validateExaminationAllocationSettings(input: unknown): ExaminationAllocationSettings {
  const parsed = parseExaminationAllocationSettings(input);
  if (parsed.maxSameClassPerRoom < 1 || parsed.maxSameClassPerRoom > 500) {
    throw new AppError(400, 'Maximum students from the same class per room must be between 1 and 500');
  }
  if (parsed.maxClassesPerRoom !== null && (parsed.maxClassesPerRoom < 1 || parsed.maxClassesPerRoom > 50)) {
    throw new AppError(400, 'Maximum classes per room must be between 1 and 50, or empty for no limit');
  }
  return parsed;
}
