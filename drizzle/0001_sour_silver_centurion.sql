CREATE TABLE "qwixx_history_maintenance" (
	"task" text PRIMARY KEY NOT NULL,
	"last_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_completed_at" timestamp with time zone,
	"last_abandoned_count" integer DEFAULT 0 NOT NULL,
	"last_deleted_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
INSERT INTO "qwixx_history_maintenance" ("task", "last_started_at")
VALUES ('session_lifecycle', '-infinity'::timestamptz);--> statement-breakpoint
ALTER TABLE "qwixx_game_sessions" ADD COLUMN "abandoned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "qwixx_game_sessions" ADD COLUMN "purge_after" timestamp with time zone;--> statement-breakpoint
UPDATE "qwixx_game_sessions"
SET "purge_after" = "completed_at" + interval '24 months'
WHERE "status" = 'completed'
	AND "completed_at" IS NOT NULL
	AND "purge_after" IS NULL;--> statement-breakpoint
CREATE INDEX "qwixx_game_sessions_purge_after_idx" ON "qwixx_game_sessions" USING btree ("purge_after");
