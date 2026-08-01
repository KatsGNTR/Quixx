CREATE TABLE "qwixx_game_moves" (
	"game_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"actor_id" text NOT NULL,
	"actor_kind" text NOT NULL,
	"phase" text NOT NULL,
	"round_number" integer NOT NULL,
	"command" jsonb NOT NULL,
	"client_created_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qwixx_game_moves_game_id_sequence_pk" PRIMARY KEY("game_id","sequence")
);
--> statement-breakpoint
CREATE TABLE "qwixx_game_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"write_token_hash" text NOT NULL,
	"mode" text NOT NULL,
	"status" text NOT NULL,
	"state_version" smallint NOT NULL,
	"human_count" smallint NOT NULL,
	"bot_count" smallint NOT NULL,
	"difficulty" text,
	"owner_email" text,
	"owner_display_name" text,
	"initial_state" jsonb NOT NULL,
	"latest_state" jsonb NOT NULL,
	"latest_sequence" integer DEFAULT 0 NOT NULL,
	"final_stats" jsonb,
	"client_started_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "qwixx_game_snapshots" (
	"game_id" uuid NOT NULL,
	"sequence" integer NOT NULL,
	"state" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "qwixx_game_snapshots_game_id_sequence_pk" PRIMARY KEY("game_id","sequence")
);
--> statement-breakpoint
ALTER TABLE "qwixx_game_moves" ADD CONSTRAINT "qwixx_game_moves_game_id_qwixx_game_sessions_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."qwixx_game_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qwixx_game_snapshots" ADD CONSTRAINT "qwixx_game_snapshots_game_id_qwixx_game_sessions_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."qwixx_game_sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "qwixx_game_moves_actor_idx" ON "qwixx_game_moves" USING btree ("actor_kind","actor_id");--> statement-breakpoint
CREATE INDEX "qwixx_game_sessions_owner_started_idx" ON "qwixx_game_sessions" USING btree ("owner_email","started_at");--> statement-breakpoint
CREATE INDEX "qwixx_game_sessions_mode_started_idx" ON "qwixx_game_sessions" USING btree ("mode","started_at");--> statement-breakpoint
CREATE INDEX "qwixx_game_sessions_status_updated_idx" ON "qwixx_game_sessions" USING btree ("status","updated_at");