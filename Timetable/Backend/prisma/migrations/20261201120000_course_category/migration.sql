-- Optional grouping category for courses (e.g. NUMBERS, ENGLISH, HEALTH HABITS).
-- Report cards group subjects under these categories.
ALTER TABLE "timetable_course_config"
ADD COLUMN IF NOT EXISTS "category" TEXT;
