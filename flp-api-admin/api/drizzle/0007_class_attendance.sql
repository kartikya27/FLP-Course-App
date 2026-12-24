CREATE TYPE "public"."attendance_status" AS ENUM('present', 'absent');--> statement-breakpoint
CREATE TYPE "public"."attendance_mode" AS ENUM('online', 'offline');--> statement-breakpoint
CREATE TABLE "class_attendance" (
	"live_class_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"mode" "attendance_mode",
	"mode_requested_at" timestamp with time zone,
	"status" "attendance_status",
	"marked_by" uuid,
	"marked_at" timestamp with time zone,
	"joined_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "class_attendance_live_class_id_user_id_pk" PRIMARY KEY("live_class_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "class_attendance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "batch_members" ADD COLUMN "mode" "attendance_mode" DEFAULT 'online' NOT NULL;--> statement-breakpoint
ALTER TABLE "class_attendance" ADD CONSTRAINT "class_attendance_live_class_id_live_classes_id_fk" FOREIGN KEY ("live_class_id") REFERENCES "public"."live_classes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_attendance" ADD CONSTRAINT "class_attendance_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_attendance" ADD CONSTRAINT "class_attendance_marked_by_profiles_id_fk" FOREIGN KEY ("marked_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "class_attendance_user_idx" ON "class_attendance" USING btree ("user_id");