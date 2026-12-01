-- Examination attendance: reported incidents and append-only audit trail.
DO $$ BEGIN
  CREATE TYPE "ExaminationAttendanceIssueStatus" AS ENUM ('PENDING', 'UNDER_REVIEW', 'RESOLVED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ExaminationAttendanceAuditAction" AS ENUM ('MANUAL_MARK', 'CORRECTION', 'DOS_OVERRIDE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "examination_attendance_issues" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "examination_list_id" TEXT NOT NULL,
  "room_id" TEXT NOT NULL,
  "room_name" TEXT,
  "room_number" TEXT,
  "list_code" TEXT,
  "student_id" TEXT NOT NULL,
  "student_code" TEXT,
  "student_name" TEXT NOT NULL,
  "class_id" TEXT,
  "class_name" TEXT,
  "exam_date" TIMESTAMP(3) NOT NULL,
  "session" "ExaminationSessionPeriod" NOT NULL,
  "session_code" TEXT NOT NULL DEFAULT 'MORNING',
  "session_name" TEXT NOT NULL DEFAULT 'Morning',
  "issue_description" TEXT NOT NULL,
  "status" "ExaminationAttendanceIssueStatus" NOT NULL DEFAULT 'PENDING',
  "reported_by_user_id" TEXT,
  "reported_by_name" TEXT,
  "reported_by_role" TEXT,
  "reported_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "examination_attendance_issues_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "exam_attendance_issue_list_session_idx"
  ON "examination_attendance_issues" ("organization_id", "examination_list_id", "exam_date", "session_code");
CREATE INDEX IF NOT EXISTS "exam_attendance_issue_student_session_idx"
  ON "examination_attendance_issues" ("organization_id", "student_id", "exam_date", "session_code");
CREATE INDEX IF NOT EXISTS "exam_attendance_issue_room_session_idx"
  ON "examination_attendance_issues" ("room_id", "exam_date", "session_code");

CREATE TABLE IF NOT EXISTS "examination_attendance_audit_logs" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "examination_list_id" TEXT NOT NULL,
  "room_id" TEXT NOT NULL,
  "student_id" TEXT NOT NULL,
  "student_name" TEXT,
  "exam_date" TIMESTAMP(3) NOT NULL,
  "session" "ExaminationSessionPeriod" NOT NULL,
  "session_code" TEXT NOT NULL,
  "previous_status" "ExaminationAttendanceStatus",
  "new_status" "ExaminationAttendanceStatus" NOT NULL,
  "action_type" "ExaminationAttendanceAuditAction" NOT NULL,
  "reason" TEXT,
  "performed_by_user_id" TEXT,
  "performed_by_name" TEXT,
  "performed_by_role" TEXT,
  "performed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "examination_attendance_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "exam_attendance_audit_list_session_idx"
  ON "examination_attendance_audit_logs" ("organization_id", "examination_list_id", "exam_date", "session_code");
CREATE INDEX IF NOT EXISTS "exam_attendance_audit_student_session_idx"
  ON "examination_attendance_audit_logs" ("organization_id", "student_id", "exam_date", "session_code");
