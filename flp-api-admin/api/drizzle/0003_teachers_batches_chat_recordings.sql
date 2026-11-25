CREATE TYPE "public"."batch_message_kind" AS ENUM('announcement', 'to_teacher', 'to_student');--> statement-breakpoint
CREATE TYPE "public"."batch_status" AS ENUM('active', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."recording_status" AS ENUM('pending', 'copying', 'ready', 'failed');--> statement-breakpoint
CREATE TYPE "public"."teacher_status" AS ENUM('active', 'inactive');--> statement-breakpoint
ALTER TYPE "public"."profile_role" ADD VALUE 'teacher';--> statement-breakpoint
CREATE TABLE "batch_members" (
	"batch_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"added_by" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batch_members_batch_id_user_id_pk" PRIMARY KEY("batch_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "batch_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "batch_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"sender_id" uuid NOT NULL,
	"kind" "batch_message_kind" NOT NULL,
	"recipient_id" uuid,
	"reply_to_id" uuid,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "batch_messages_recipient_check" CHECK (("batch_messages"."kind" = 'to_student') = ("batch_messages"."recipient_id" is not null)),
	CONSTRAINT "batch_messages_body_check" CHECK (char_length("batch_messages"."body") between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "batch_messages" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "batch_reads" (
	"batch_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batch_reads_batch_id_user_id_pk" PRIMARY KEY("batch_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "batch_reads" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"course_id" uuid,
	"teacher_id" uuid NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"capacity" integer,
	"status" "batch_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "batches_capacity_check" CHECK ("batches"."capacity" is null or "batches"."capacity" > 0),
	CONSTRAINT "batches_dates_check" CHECK ("batches"."ends_on" is null or "batches"."ends_on" >= "batches"."starts_on")
);
--> statement-breakpoint
ALTER TABLE "batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "class_recordings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"live_class_id" uuid NOT NULL,
	"zoom_file_id" text NOT NULL,
	"recording_type" text NOT NULL,
	"download_url" text,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"file_size" bigint,
	"status" "recording_status" DEFAULT 'pending' NOT NULL,
	"bunny_video_id" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_recordings_zoom_file_id_unique" UNIQUE("zoom_file_id")
);
--> statement-breakpoint
ALTER TABLE "class_recordings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "teachers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid,
	"full_name" text NOT NULL,
	"email" text,
	"phone" text,
	"headline" text DEFAULT '' NOT NULL,
	"bio" text DEFAULT '' NOT NULL,
	"photo_url" text,
	"zoom_user" text,
	"status" "teacher_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teachers_profile_id_unique" UNIQUE("profile_id")
);
--> statement-breakpoint
ALTER TABLE "teachers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "live_classes" DROP CONSTRAINT "live_classes_sellable_check";--> statement-breakpoint
ALTER TABLE "courses" ADD COLUMN "teacher_id" uuid;--> statement-breakpoint
ALTER TABLE "live_classes" ADD COLUMN "batch_id" uuid;--> statement-breakpoint
ALTER TABLE "live_classes" ADD COLUMN "teacher_id" uuid;--> statement-breakpoint
ALTER TABLE "live_classes" ADD COLUMN "zoom_join_url" text;--> statement-breakpoint
ALTER TABLE "live_classes" ADD COLUMN "extended_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "live_classes" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "batch_members" ADD CONSTRAINT "batch_members_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_members" ADD CONSTRAINT "batch_members_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_members" ADD CONSTRAINT "batch_members_added_by_profiles_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_messages" ADD CONSTRAINT "batch_messages_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_messages" ADD CONSTRAINT "batch_messages_sender_id_profiles_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_messages" ADD CONSTRAINT "batch_messages_recipient_id_profiles_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_messages" ADD CONSTRAINT "batch_messages_reply_to_id_batch_messages_id_fk" FOREIGN KEY ("reply_to_id") REFERENCES "public"."batch_messages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_reads" ADD CONSTRAINT "batch_reads_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_reads" ADD CONSTRAINT "batch_reads_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batches" ADD CONSTRAINT "batches_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_recordings" ADD CONSTRAINT "class_recordings_live_class_id_live_classes_id_fk" FOREIGN KEY ("live_class_id") REFERENCES "public"."live_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teachers" ADD CONSTRAINT "teachers_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "batch_members_user_idx" ON "batch_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "batch_messages_batch_idx" ON "batch_messages" USING btree ("batch_id","created_at");--> statement-breakpoint
CREATE INDEX "batches_teacher_idx" ON "batches" USING btree ("teacher_id");--> statement-breakpoint
CREATE INDEX "class_recordings_class_idx" ON "class_recordings" USING btree ("live_class_id");--> statement-breakpoint
CREATE INDEX "class_recordings_status_idx" ON "class_recordings" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "teachers_email_idx" ON "teachers" USING btree (lower("email"));--> statement-breakpoint
ALTER TABLE "courses" ADD CONSTRAINT "courses_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_classes" ADD CONSTRAINT "live_classes_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_classes" ADD CONSTRAINT "live_classes_teacher_id_teachers_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "public"."teachers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_classes_batch_idx" ON "live_classes" USING btree ("batch_id");--> statement-breakpoint
ALTER TABLE "live_classes" ADD CONSTRAINT "live_classes_extension_check" CHECK ("live_classes"."extended_minutes" between 0 and 180);--> statement-breakpoint
ALTER TABLE "live_classes" ADD CONSTRAINT "live_classes_sellable_check" CHECK ("live_classes"."course_id" is not null or "live_classes"."price_paise" is not null or "live_classes"."batch_id" is not null);--> statement-breakpoint
-- Backfill: every instructor name already typed on a course or class becomes a teacher.
INSERT INTO "teachers" ("full_name")
SELECT DISTINCT trim(n."name") FROM (
	SELECT "instructor_name" AS "name" FROM "courses"
	UNION SELECT "instructor_name" FROM "live_classes"
) n WHERE trim(n."name") <> '';--> statement-breakpoint
UPDATE "courses" c SET "teacher_id" = t."id" FROM "teachers" t WHERE t."full_name" = trim(c."instructor_name");--> statement-breakpoint
UPDATE "live_classes" l SET "teacher_id" = t."id" FROM "teachers" t WHERE t."full_name" = trim(l."instructor_name");
