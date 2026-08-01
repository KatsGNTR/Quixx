CREATE TABLE "qwixx_history_rate_limits" (
	"owner_user_id" text NOT NULL,
	"route_key" text NOT NULL,
	"window_started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"request_count" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qwixx_history_rate_limits_owner_user_id_route_key_pk" PRIMARY KEY("owner_user_id","route_key")
);
--> statement-breakpoint
ALTER TABLE "qwixx_game_sessions" ADD COLUMN "owner_user_id" text;--> statement-breakpoint
CREATE INDEX "qwixx_game_sessions_owner_completed_idx" ON "qwixx_game_sessions" USING btree ("owner_user_id","completed_at","id");