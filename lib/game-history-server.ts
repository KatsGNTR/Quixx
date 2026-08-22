import type { ChatGPTUser } from "./chatgpt-user.ts";
import type { getSql } from "../db/index.ts";
import {
  encodeHistoryCursor,
  type GameSummary,
  type HistoryCursor,
  type HistoryGame,
  type HistoryListItem,
  type HistoryMove,
  type HistoryPage,
  type HistorySnapshot,
  HISTORY_TREND_GAME_MAX,
  type HistoryTrendGame,
  type HistoryTrendResponse,
} from "./game-history-access.ts";
import type { GameState } from "./qwixx.ts";

type HistorySql = ReturnType<typeof getSql>;

export type HistoryRouteKey = "list" | "trends" | "detail" | "export" | "delete";

const RATE_LIMITS: Record<HistoryRouteKey, number> = {
  list: 60,
  trends: 60,
  detail: 120,
  export: 30,
  delete: 20,
};

export async function listOwnedScoreTrends(
  sql: HistorySql,
  ownerUserId: string,
): Promise<HistoryTrendResponse> {
  const rowLimit = HISTORY_TREND_GAME_MAX + 1;
  const rows = await sql`
    WITH recent_games AS (
      SELECT
        id,
        mode,
        human_count + bot_count AS player_count,
        completed_at,
        final_stats
      FROM qwixx_game_sessions
      WHERE owner_user_id = ${ownerUserId}
        AND status = 'completed'
        AND completed_at IS NOT NULL
        AND final_stats IS NOT NULL
      ORDER BY completed_at DESC, id DESC
      LIMIT ${rowLimit}
    )
    SELECT
      recent_games.id,
      recent_games.mode,
      recent_games.player_count,
      recent_games.completed_at,
      participant.ordinality AS participant_order,
      participant.value ->> 'name' AS participant_name,
      participant.value ->> 'kind' AS participant_kind,
      participant.value ->> 'score' AS participant_score
    FROM recent_games
    CROSS JOIN LATERAL jsonb_array_elements(recent_games.final_stats -> 'players')
      WITH ORDINALITY AS participant(value, ordinality)
    ORDER BY recent_games.completed_at ASC, recent_games.id ASC, participant.ordinality ASC
  `;
  return mapHistoryTrendRows(rows, HISTORY_TREND_GAME_MAX);
}

export function mapHistoryTrendRows(
  rows: Array<Record<string, unknown>>,
  maxGames = HISTORY_TREND_GAME_MAX,
): HistoryTrendResponse {
  const gamesById = new Map<string, HistoryTrendGame>();
  for (const row of rows) {
    const gameId = String(row.id);
    let game = gamesById.get(gameId);
    if (!game) {
      game = {
        gameId,
        mode: row.mode as HistoryTrendGame["mode"],
        playerCount: Number(row.player_count),
        completedAt: toIso(row.completed_at),
        players: [],
      };
      gamesById.set(gameId, game);
    }
    game.players.push({
      name: String(row.participant_name),
      kind: row.participant_kind === "bot" ? "bot" : "human",
      score: Number(row.participant_score),
    });
  }
  const allGames = [...gamesById.values()];
  return {
    games: allGames.slice(Math.max(0, allGames.length - maxGames)),
    truncated: allGames.length > maxGames,
    maxGames,
  };
}

export async function claimLegacyHistory(
  sql: HistorySql,
  user: ChatGPTUser,
): Promise<number> {
  const rows = await sql`
    UPDATE qwixx_game_sessions
    SET owner_user_id = ${user.id}
    WHERE owner_user_id IS NULL
      AND owner_email IS NOT NULL
      AND lower(owner_email) = lower(${user.email})
    RETURNING id
  `;
  return rows.length;
}

export async function consumeHistoryRateLimit(
  sql: HistorySql,
  ownerUserId: string,
  routeKey: HistoryRouteKey,
): Promise<boolean> {
  const rows = await sql`
    INSERT INTO qwixx_history_rate_limits (
      owner_user_id,
      route_key,
      window_started_at,
      request_count,
      updated_at
    ) VALUES (${ownerUserId}, ${routeKey}, date_trunc('minute', now()), 1, now())
    ON CONFLICT (owner_user_id, route_key) DO UPDATE SET
      window_started_at = CASE
        WHEN qwixx_history_rate_limits.window_started_at < date_trunc('minute', now())
          THEN date_trunc('minute', now())
        ELSE qwixx_history_rate_limits.window_started_at
      END,
      request_count = CASE
        WHEN qwixx_history_rate_limits.window_started_at < date_trunc('minute', now())
          THEN 1
        ELSE qwixx_history_rate_limits.request_count + 1
      END,
      updated_at = now()
    RETURNING request_count
  `;
  const count = Number((rows[0] as { request_count?: number | string })?.request_count ?? 0);
  return count > 0 && count <= RATE_LIMITS[routeKey];
}

export async function listOwnedCompletedGames(
  sql: HistorySql,
  ownerUserId: string,
  limit: number,
  cursor: HistoryCursor | null,
): Promise<HistoryPage> {
  const rowLimit = limit + 1;
  const rows = cursor
    ? await sql`
        SELECT
          id,
          mode,
          state_version,
          human_count,
          bot_count,
          difficulty,
          latest_sequence,
          client_started_at,
          completed_at,
          final_stats
        FROM qwixx_game_sessions
        WHERE owner_user_id = ${ownerUserId}
          AND status = 'completed'
          AND completed_at IS NOT NULL
          AND final_stats IS NOT NULL
          AND (completed_at, id) < (
            ${cursor.completedAt}::timestamptz,
            ${cursor.gameId}::uuid
          )
        ORDER BY completed_at DESC, id DESC
        LIMIT ${rowLimit}
      `
    : await sql`
        SELECT
          id,
          mode,
          state_version,
          human_count,
          bot_count,
          difficulty,
          latest_sequence,
          client_started_at,
          completed_at,
          final_stats
        FROM qwixx_game_sessions
        WHERE owner_user_id = ${ownerUserId}
          AND status = 'completed'
          AND completed_at IS NOT NULL
          AND final_stats IS NOT NULL
        ORDER BY completed_at DESC, id DESC
        LIMIT ${rowLimit}
      `;

  const games = rows.slice(0, limit).map(mapListItem);
  const last = games.at(-1);
  return {
    games,
    nextCursor:
      rows.length > limit && last
        ? encodeHistoryCursor({
            completedAt: last.completedAt,
            gameId: last.gameId,
          })
        : null,
  };
}

export async function loadOwnedCompletedGame(
  sql: HistorySql,
  ownerUserId: string,
  gameId: string,
): Promise<HistoryGame | null> {
  const sessionRows = await sql`
    SELECT
      id,
      mode,
      state_version,
      human_count,
      bot_count,
      difficulty,
      latest_sequence,
      client_started_at,
      completed_at,
      final_stats,
      initial_state,
      latest_state
    FROM qwixx_game_sessions
    WHERE id = ${gameId}::uuid
      AND owner_user_id = ${ownerUserId}
      AND status = 'completed'
      AND completed_at IS NOT NULL
      AND final_stats IS NOT NULL
    LIMIT 1
  `;
  const session = sessionRows[0];
  if (!session) return null;

  const [moveRows, snapshotRows] = await Promise.all([
    sql`
      SELECT
        sequence,
        command,
        actor_kind,
        phase,
        round_number,
        client_created_at
      FROM qwixx_game_moves
      WHERE game_id = ${gameId}::uuid
      ORDER BY sequence ASC
    `,
    sql`
      SELECT sequence, state
      FROM qwixx_game_snapshots
      WHERE game_id = ${gameId}::uuid
      ORDER BY sequence ASC
    `,
  ]);

  return {
    ...mapListItem(session),
    initialState: session.initial_state as GameState,
    latestState: session.latest_state as GameState,
    moves: moveRows.map((row) => ({
      sequence: Number(row.sequence),
      command: row.command,
      actorKind: row.actor_kind,
      phase: row.phase,
      roundNumber: Number(row.round_number),
      clientCreatedAt: toIso(row.client_created_at),
    })) as HistoryMove[],
    snapshots: snapshotRows.map((row) => ({
      sequence: Number(row.sequence),
      state: row.state,
    })) as HistorySnapshot[],
  };
}

export async function deleteOwnedCompletedGame(
  sql: HistorySql,
  ownerUserId: string,
  gameId: string,
): Promise<{ deleted: boolean; removedMoves: number; removedSnapshots: number }> {
  const rows = await sql`
    WITH target AS (
      SELECT id
      FROM qwixx_game_sessions
      WHERE id = ${gameId}::uuid
        AND owner_user_id = ${ownerUserId}
        AND status = 'completed'
    ),
    counts AS (
      SELECT
        (SELECT count(*) FROM qwixx_game_moves WHERE game_id IN (SELECT id FROM target)) AS moves,
        (SELECT count(*) FROM qwixx_game_snapshots WHERE game_id IN (SELECT id FROM target)) AS snapshots
    ),
    deleted AS (
      DELETE FROM qwixx_game_sessions
      WHERE id IN (SELECT id FROM target)
      RETURNING id
    )
    SELECT
      EXISTS (SELECT 1 FROM deleted) AS deleted,
      counts.moves,
      counts.snapshots
    FROM counts
  `;
  const row = rows[0] as
    | { deleted?: boolean; moves?: number | string; snapshots?: number | string }
    | undefined;
  return {
    deleted: row?.deleted === true,
    removedMoves: Number(row?.moves ?? 0),
    removedSnapshots: Number(row?.snapshots ?? 0),
  };
}

function mapListItem(row: Record<string, unknown>): HistoryListItem {
  return {
    gameId: String(row.id),
    mode: row.mode as HistoryListItem["mode"],
    stateVersion: Number(row.state_version),
    humanCount: Number(row.human_count),
    botCount: Number(row.bot_count),
    difficulty: row.difficulty === null ? null : String(row.difficulty),
    latestSequence: Number(row.latest_sequence),
    startedAt: toIso(row.client_started_at),
    completedAt: toIso(row.completed_at),
    finalStats: row.final_stats as GameSummary,
  };
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return new Date(String(value)).toISOString();
}
