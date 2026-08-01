import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const gameSessions = pgTable(
  "qwixx_game_sessions",
  {
    id: uuid("id").primaryKey(),
    writeTokenHash: text("write_token_hash").notNull(),
    mode: text("mode").notNull(),
    status: text("status").notNull(),
    stateVersion: smallint("state_version").notNull(),
    humanCount: smallint("human_count").notNull(),
    botCount: smallint("bot_count").notNull(),
    difficulty: text("difficulty"),
    ownerUserId: text("owner_user_id"),
    ownerEmail: text("owner_email"),
    ownerDisplayName: text("owner_display_name"),
    initialState: jsonb("initial_state").notNull(),
    latestState: jsonb("latest_state").notNull(),
    latestSequence: integer("latest_sequence").notNull().default(0),
    finalStats: jsonb("final_stats"),
    clientStartedAt: timestamp("client_started_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", {
      withTimezone: true,
      mode: "string",
    }),
    abandonedAt: timestamp("abandoned_at", {
      withTimezone: true,
      mode: "string",
    }),
    purgeAfter: timestamp("purge_after", {
      withTimezone: true,
      mode: "string",
    }),
  },
  (table) => [
    index("qwixx_game_sessions_owner_started_idx").on(
      table.ownerEmail,
      table.startedAt,
    ),
    index("qwixx_game_sessions_owner_completed_idx").on(
      table.ownerUserId,
      table.completedAt,
      table.id,
    ),
    index("qwixx_game_sessions_mode_started_idx").on(
      table.mode,
      table.startedAt,
    ),
    index("qwixx_game_sessions_status_updated_idx").on(
      table.status,
      table.updatedAt,
    ),
    index("qwixx_game_sessions_purge_after_idx").on(table.purgeAfter),
  ],
);

export const historyMaintenance = pgTable("qwixx_history_maintenance", {
  task: text("task").primaryKey(),
  lastStartedAt: timestamp("last_started_at", {
    withTimezone: true,
    mode: "string",
  })
    .notNull()
    .defaultNow(),
  lastCompletedAt: timestamp("last_completed_at", {
    withTimezone: true,
    mode: "string",
  }),
  lastAbandonedCount: integer("last_abandoned_count").notNull().default(0),
  lastDeletedCount: integer("last_deleted_count").notNull().default(0),
});

export const historyRateLimits = pgTable(
  "qwixx_history_rate_limits",
  {
    ownerUserId: text("owner_user_id").notNull(),
    routeKey: text("route_key").notNull(),
    windowStartedAt: timestamp("window_started_at", {
      withTimezone: true,
      mode: "string",
    })
      .notNull()
      .defaultNow(),
    requestCount: integer("request_count").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.ownerUserId, table.routeKey] })],
);

export const gameMoves = pgTable(
  "qwixx_game_moves",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    actorId: text("actor_id").notNull(),
    actorKind: text("actor_kind").notNull(),
    phase: text("phase").notNull(),
    roundNumber: integer("round_number").notNull(),
    command: jsonb("command").notNull(),
    clientCreatedAt: timestamp("client_created_at", {
      withTimezone: true,
      mode: "string",
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.gameId, table.sequence] }),
    index("qwixx_game_moves_actor_idx").on(table.actorKind, table.actorId),
  ],
);

export const gameSnapshots = pgTable(
  "qwixx_game_snapshots",
  {
    gameId: uuid("game_id")
      .notNull()
      .references(() => gameSessions.id, { onDelete: "cascade" }),
    sequence: integer("sequence").notNull(),
    state: jsonb("state").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.sequence] })],
);
