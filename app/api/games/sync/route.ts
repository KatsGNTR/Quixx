import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getSql } from "@/db";
import {
  buildGameSummary,
  parseGameSyncPayload,
  type GameSyncMove,
} from "@/lib/game-history";
import { runSessionMaintenance } from "@/lib/game-history-maintenance";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 750_000;

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function databaseMoves(moves: GameSyncMove[]) {
  return moves.map((move) => ({
    sequence: move.sequence,
    command: move.command,
    actor_id: move.command.playerId,
    actor_kind: move.actorKind,
    phase: move.phase,
    round_number: move.roundNumber,
    client_created_at: move.clientCreatedAt,
    snapshot_state: move.snapshotState ?? null,
  }));
}

export async function POST(request: Request): Promise<Response> {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return json({ saved: false, error: "Cross-site requests are not accepted." }, 403);
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return json({ saved: false, error: "Payload is too large." }, 413);
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return json({ saved: false, error: "Could not read request body." }, 400);
  }
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return json({ saved: false, error: "Payload is too large." }, 413);
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(rawBody);
  } catch {
    return json({ saved: false, error: "Request body must be JSON." }, 400);
  }

  const payload = parseGameSyncPayload(decoded);
  if (!payload) {
    return json({ saved: false, error: "Invalid game-history payload." }, 400);
  }

  const user = await getChatGPTUser();
  const writeTokenHash = await sha256Hex(payload.writeToken);
  const humanCount = payload.initialState.players.filter(
    (player) => player.kind === "human",
  ).length;
  const botCount = payload.initialState.players.length - humanCount;
  const difficulty = payload.initialState.players.find(
    (player) => player.kind === "bot",
  )?.difficulty ?? null;
  const completed = payload.latestState.phase === "gameover";
  const finalStats = completed ? buildGameSummary(payload.latestState) : null;
  const movesJson = JSON.stringify(databaseMoves(payload.moves));

  try {
    const sql = getSql();
    const rows = await sql`
      WITH upserted_game AS (
        INSERT INTO qwixx_game_sessions (
          id,
          write_token_hash,
          mode,
          status,
          state_version,
          human_count,
          bot_count,
          difficulty,
          owner_email,
          owner_display_name,
          initial_state,
          latest_state,
          latest_sequence,
          final_stats,
          client_started_at,
          completed_at,
          abandoned_at,
          purge_after
        ) VALUES (
          ${payload.gameId}::uuid,
          ${writeTokenHash},
          ${payload.mode},
          ${completed ? "completed" : "in_progress"},
          ${payload.latestState.version},
          ${humanCount},
          ${botCount},
          ${difficulty},
          ${user?.email ?? null},
          ${user?.displayName ?? null},
          ${JSON.stringify(payload.initialState)}::jsonb,
          ${JSON.stringify(payload.latestState)}::jsonb,
          ${payload.latestSequence},
          ${finalStats ? JSON.stringify(finalStats) : null}::jsonb,
          ${payload.startedAt}::timestamptz,
          ${completed ? new Date().toISOString() : null}::timestamptz,
          NULL,
          CASE
            WHEN ${completed} THEN now() + interval '24 months'
            ELSE NULL
          END
        )
        ON CONFLICT (id) DO UPDATE SET
          owner_email = COALESCE(qwixx_game_sessions.owner_email, EXCLUDED.owner_email),
          owner_display_name = COALESCE(
            qwixx_game_sessions.owner_display_name,
            EXCLUDED.owner_display_name
          ),
          latest_state = CASE
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              THEN EXCLUDED.latest_state
            ELSE qwixx_game_sessions.latest_state
          END,
          latest_sequence = GREATEST(
            qwixx_game_sessions.latest_sequence,
            EXCLUDED.latest_sequence
          ),
          status = CASE
            WHEN qwixx_game_sessions.status = 'completed'
              THEN 'completed'
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              THEN EXCLUDED.status
            ELSE qwixx_game_sessions.status
          END,
          final_stats = CASE
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              THEN COALESCE(EXCLUDED.final_stats, qwixx_game_sessions.final_stats)
            ELSE qwixx_game_sessions.final_stats
          END,
          completed_at = CASE
            WHEN EXCLUDED.status = 'completed'
              THEN COALESCE(qwixx_game_sessions.completed_at, EXCLUDED.completed_at)
            ELSE qwixx_game_sessions.completed_at
          END,
          abandoned_at = CASE
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              AND qwixx_game_sessions.status <> 'completed'
              THEN NULL
            ELSE qwixx_game_sessions.abandoned_at
          END,
          purge_after = CASE
            WHEN qwixx_game_sessions.status = 'completed'
              THEN qwixx_game_sessions.purge_after
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              AND EXCLUDED.status = 'completed'
              THEN COALESCE(
                qwixx_game_sessions.completed_at,
                EXCLUDED.completed_at
              ) + interval '24 months'
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              THEN NULL
            ELSE qwixx_game_sessions.purge_after
          END,
          updated_at = CASE
            WHEN EXCLUDED.latest_sequence >= qwixx_game_sessions.latest_sequence
              THEN now()
            ELSE qwixx_game_sessions.updated_at
          END
        WHERE qwixx_game_sessions.write_token_hash = EXCLUDED.write_token_hash
        RETURNING id
      ),
      move_rows AS (
        SELECT input.*
        FROM jsonb_to_recordset(${movesJson}::jsonb) AS input(
          sequence integer,
          command jsonb,
          actor_id text,
          actor_kind text,
          phase text,
          round_number integer,
          client_created_at timestamptz,
          snapshot_state jsonb
        )
      ),
      inserted_initial_snapshot AS (
        INSERT INTO qwixx_game_snapshots (game_id, sequence, state)
        SELECT id, 0, ${JSON.stringify(payload.initialState)}::jsonb
        FROM upserted_game
        ON CONFLICT (game_id, sequence) DO NOTHING
        RETURNING sequence
      ),
      inserted_moves AS (
        INSERT INTO qwixx_game_moves (
          game_id,
          sequence,
          actor_id,
          actor_kind,
          phase,
          round_number,
          command,
          client_created_at
        )
        SELECT
          upserted_game.id,
          move_rows.sequence,
          move_rows.actor_id,
          move_rows.actor_kind,
          move_rows.phase,
          move_rows.round_number,
          move_rows.command,
          move_rows.client_created_at
        FROM upserted_game
        CROSS JOIN move_rows
        ON CONFLICT (game_id, sequence) DO NOTHING
        RETURNING sequence
      ),
      inserted_snapshots AS (
        INSERT INTO qwixx_game_snapshots (game_id, sequence, state)
        SELECT
          upserted_game.id,
          move_rows.sequence,
          move_rows.snapshot_state
        FROM upserted_game
        CROSS JOIN move_rows
        WHERE move_rows.snapshot_state IS NOT NULL
        ON CONFLICT (game_id, sequence) DO NOTHING
        RETURNING sequence
      )
      SELECT
        EXISTS (SELECT 1 FROM upserted_game) AS accepted,
        (SELECT count(*) FROM inserted_moves) AS inserted_moves,
        (SELECT count(*) FROM inserted_snapshots) AS inserted_snapshots,
        (SELECT count(*) FROM inserted_initial_snapshot) AS inserted_initial_snapshot
    `;

    const result = rows[0] as
      | { accepted?: boolean; inserted_moves?: string | number }
      | undefined;
    if (!result?.accepted) {
      return json({ saved: false, error: "Game write token was rejected." }, 403);
    }

    try {
      const maintenance = await runSessionMaintenance(sql);
      if (maintenance) {
        console.info("Game-history maintenance completed", maintenance);
      }
    } catch (error) {
      console.error(
        "Game-history maintenance failed",
        error instanceof Error ? error.name : "UnknownError",
      );
    }

    return json({
      saved: true,
      latestSequence: payload.latestSequence,
      insertedMoves: Number(result.inserted_moves ?? 0),
    });
  } catch (error) {
    console.error(
      "Game-history persistence failed",
      error instanceof Error ? error.name : "UnknownError",
    );
    return json({ saved: false, error: "Game history is temporarily unavailable." }, 503);
  }
}
