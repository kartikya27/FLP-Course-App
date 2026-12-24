ALTER TABLE "lesson_progress" ADD COLUMN "watched_seconds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_progress" ADD COLUMN "credited_at" timestamp with time zone;--> statement-breakpoint
-- Progress saved before watch tracking: trust the saved position, and count finished lessons as watched.
UPDATE "lesson_progress" lp SET "watched_seconds" = greatest(lp."position_seconds", CASE WHEN lp."completed_at" IS NOT NULL THEN coalesce(l."duration_seconds", 0) ELSE 0 END)
FROM "lessons" l WHERE l."id" = lp."lesson_id";
