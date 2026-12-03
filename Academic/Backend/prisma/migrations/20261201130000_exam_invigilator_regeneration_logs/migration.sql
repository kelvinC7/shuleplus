-- CreateTable
CREATE TABLE "examination_invigilator_regeneration_logs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "examination_type_id" TEXT,
    "examination_type_name" TEXT,
    "examination_list_ids" JSONB NOT NULL,
    "examination_list_names" JSONB,
    "academic_year" TEXT,
    "term" TEXT,
    "performed_by_user_id" TEXT,
    "performed_by_name" TEXT,
    "selected_teacher_ids" JSONB NOT NULL,
    "selected_teacher_names" JSONB,
    "previous_teacher_ids" JSONB,
    "previous_teacher_names" JSONB,
    "new_teacher_ids" JSONB,
    "new_teacher_names" JSONB,
    "added_teacher_ids" JSONB,
    "removed_teacher_ids" JSONB,
    "changed_room_count" INTEGER NOT NULL DEFAULT 0,
    "total_rooms" INTEGER NOT NULL DEFAULT 0,
    "total_sessions" INTEGER NOT NULL DEFAULT 0,
    "total_exam_dates" INTEGER NOT NULL DEFAULT 0,
    "selected_teachers" INTEGER NOT NULL DEFAULT 0,
    "available_teachers" INTEGER NOT NULL DEFAULT 0,
    "unassigned_rooms" INTEGER NOT NULL DEFAULT 0,
    "summary" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "examination_invigilator_regeneration_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "examination_invigilator_regeneration_logs_organization_id_created_at_idx" ON "examination_invigilator_regeneration_logs"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "examination_invigilator_regeneration_logs_organization_id_examination_type_id_idx" ON "examination_invigilator_regeneration_logs"("organization_id", "examination_type_id");
