import assert from "node:assert/strict";
import test from "node:test";

import { chatGPTUserFromHeaders } from "../lib/chatgpt-user.ts";
import {
  buildHistoryTrendSeries,
  calculateHistoryTrendMetrics,
  decodeHistoryCursor,
  filterHistoryTrendGames,
  fitHistoryTrendRegression,
  type HistoryTrendGame,
} from "../lib/game-history-access.ts";
import {
  deleteOwnedCompletedGame,
  listOwnedCompletedGames,
  listOwnedScoreTrends,
  loadOwnedCompletedGame,
  mapHistoryTrendRows,
} from "../lib/game-history-server.ts";
import { buildGameSummary } from "../lib/game-history.ts";
import { applyCommand, createGame, currentActor } from "../lib/qwixx.ts";

const gameId = "d58e59e2-7236-4c64-9c9d-9cc9d608f4ad";
const secondGameId = "a58e59e2-7236-4c64-9c9d-9cc9d608f4ad";
const thirdGameId = "958e59e2-7236-4c64-9c9d-9cc9d608f4ad";

test("Sites identity requires the stable user id and treats email as metadata", () => {
  const headers = new Headers({
    "oai-authenticated-user-id": "sites-user-42",
    "oai-authenticated-user-email": "player@example.com",
    "oai-authenticated-user-full-name": "Qwixx%20Player",
    "oai-authenticated-user-full-name-encoding": "percent-encoded-utf-8",
  });
  assert.deepEqual(chatGPTUserFromHeaders(headers), {
    id: "sites-user-42",
    displayName: "Qwixx Player",
    email: "player@example.com",
    fullName: "Qwixx Player",
  });
  headers.delete("oai-authenticated-user-id");
  assert.equal(chatGPTUserFromHeaders(headers), null);
});

test("history list sends the owner scope and creates stable cursor pagination", async () => {
  const rows = [
    listRow(gameId, "2026-08-01T13:00:00.000Z"),
    listRow(secondGameId, "2026-08-01T12:00:00.000Z"),
    listRow(thirdGameId, "2026-08-01T11:00:00.000Z"),
  ];
  const calls: Array<{ query: string; values: unknown[] }> = [];
  const sql = fakeSql((query, values) => {
    calls.push({ query, values });
    return rows;
  });
  const page = await listOwnedCompletedGames(sql, "sites-owner-a", 2, null);
  assert.deepEqual(page.games.map((game) => game.gameId), [gameId, secondGameId]);
  assert.ok(calls[0].query.includes("owner_user_id"));
  assert.ok(calls[0].values.includes("sites-owner-a"));
  assert.deepEqual(decodeHistoryCursor(page.nextCursor), {
    completedAt: "2026-08-01T12:00:00.000Z",
    gameId: secondGameId,
  });
});

test("direct game load fails closed for a different owner", async () => {
  const sql = fakeSql((_query, values) => values.includes("sites-owner-a") ? [listRow(gameId, "2026-08-01T13:00:00.000Z", true)] : []);
  assert.equal(await loadOwnedCompletedGame(sql, "sites-owner-b", gameId), null);
});

test("owner-scoped deletion reports cascaded child counts", async () => {
  const sql = fakeSql((query, values) => {
    assert.match(query, /owner_user_id/);
    assert.ok(values.includes("sites-owner-a"));
    return [{ deleted: true, moves: "18", snapshots: "3" }];
  });
  assert.deepEqual(await deleteOwnedCompletedGame(sql, "sites-owner-a", gameId), {
    deleted: true,
    removedMoves: 18,
    removedSnapshots: 3,
  });
});

test("score trends stay owner-scoped and select compact participant fields", async () => {
  const calls: Array<{ query: string; values: unknown[] }> = [];
  const sql = fakeSql((query, values) => {
    calls.push({ query, values });
    return [
      trendRow(gameId, "trainer", 3, "2026-08-01T12:00:00.000Z", "Kasimir", "human", 71),
      trendRow(gameId, "trainer", 3, "2026-08-01T12:00:00.000Z", "Race 1", "bot", 64),
    ];
  });

  const response = await listOwnedScoreTrends(sql, "sites-owner-a");

  assert.ok(calls[0].query.includes("owner_user_id"));
  assert.ok(calls[0].query.includes("participant_name"));
  assert.doesNotMatch(calls[0].query, /initial_state|latest_state|qwixx_game_moves|qwixx_game_snapshots/);
  assert.ok(calls[0].values.includes("sites-owner-a"));
  assert.deepEqual(response.games[0]?.players.map(({ name, score }) => ({ name, score })), [
    { name: "Kasimir", score: 71 },
    { name: "Race 1", score: 64 },
  ]);
});

test("score trend mapping keeps the latest bound in chronological order", () => {
  const rows = [
    trendRow(thirdGameId, "local", 2, "2026-08-01T10:00:00.000Z", "Old", "human", 30),
    trendRow(secondGameId, "trainer", 2, "2026-08-01T11:00:00.000Z", "Middle", "human", 40),
    trendRow(gameId, "trainer", 2, "2026-08-01T12:00:00.000Z", "New", "human", 50),
  ];

  const response = mapHistoryTrendRows(rows, 2);

  assert.equal(response.truncated, true);
  assert.deepEqual(response.games.map((game) => game.gameId), [secondGameId, gameId]);
  assert.equal(response.maxGames, 2);
});

test("score trend filters combine participant, mode, and table size", () => {
  const games: HistoryTrendGame[] = [
    trendGame(gameId, "trainer", 3, "Kasimir"),
    trendGame(secondGameId, "trainer", 2, "Klaudia"),
    trendGame(thirdGameId, "local", 3, "Kasimir"),
  ];

  const filtered = filterHistoryTrendGames(games, {
    playerName: " kasimir ",
    mode: "trainer",
    playerCount: 3,
  });

  assert.deepEqual(filtered.map((game) => game.gameId), [gameId]);
});

test("score trend series use each player's own consecutive completed-game numbers", () => {
  const games: HistoryTrendGame[] = [
    {
      ...trendGame(gameId, "trainer", 2, "Kasimir"),
      completedAt: "2026-08-01T10:00:00.000Z",
      players: [
        { name: "Kasimir", kind: "human", score: 100 },
        { name: "Race 1", kind: "bot", score: 62 },
      ],
    },
    {
      ...trendGame(secondGameId, "local", 2, "Klaudia"),
      completedAt: "2026-08-01T11:00:00.000Z",
      players: [
        { name: "Klaudia", kind: "human", score: 74 },
        { name: "Kasimir", kind: "human", score: 110 },
      ],
    },
    {
      ...trendGame(thirdGameId, "trainer", 2, "Klaudia"),
      completedAt: "2026-08-01T12:00:00.000Z",
      players: [
        { name: "Klaudia", kind: "human", score: 81 },
        { name: "Race 1", kind: "bot", score: 69 },
      ],
    },
  ];

  const [kasimir] = buildHistoryTrendSeries(games, " kasimir ");
  assert.equal(kasimir.name, "Kasimir");
  assert.deepEqual(kasimir.points.map(({ gameNumber, score }) => ({ gameNumber, score })), [
    { gameNumber: 1, score: 100 },
    { gameNumber: 2, score: 110 },
  ]);

  const allSeries = buildHistoryTrendSeries(games);
  const klaudia = allSeries.find((entry) => entry.name === "Klaudia");
  const race = allSeries.find((entry) => entry.name === "Race 1");
  assert.deepEqual(klaudia?.points.map((point) => point.gameNumber), [1, 2]);
  assert.deepEqual(race?.points.map((point) => point.gameNumber), [1, 2]);
});

test("score trend regression fits the player's chronological scores", () => {
  const series = buildHistoryTrendSeries([
    {
      ...trendGame(gameId, "trainer", 2, "Kasimir"),
      completedAt: "2026-08-01T10:00:00.000Z",
      players: [{ name: "Kasimir", kind: "human", score: 100 }],
    },
    {
      ...trendGame(secondGameId, "trainer", 2, "Kasimir"),
      completedAt: "2026-08-01T11:00:00.000Z",
      players: [{ name: "Kasimir", kind: "human", score: 110 }],
    },
  ], "Kasimir")[0];

  assert.equal(fitHistoryTrendRegression(series.points)?.slope, 10);
  assert.equal(fitHistoryTrendRegression(series.points)?.startScore, 100);
  assert.equal(fitHistoryTrendRegression(series.points)?.endScore, 110);
  assert.equal(fitHistoryTrendRegression(series.points.slice(0, 1)), null);
});

test("score trend metrics compare outcomes with neutral table-size expectations", () => {
  const games: HistoryTrendGame[] = [
    {
      gameId,
      mode: "trainer",
      playerCount: 2,
      completedAt: "2026-08-01T10:00:00.000Z",
      players: [
        { name: "Kasimir", kind: "human", score: 100 },
        { name: "Race 1", kind: "bot", score: 100 },
      ],
    },
    {
      gameId: secondGameId,
      mode: "local",
      playerCount: 3,
      completedAt: "2026-08-01T11:00:00.000Z",
      players: [
        { name: "Klaudia", kind: "human", score: 100 },
        { name: "Kasimir", kind: "human", score: 90 },
        { name: "Guest", kind: "human", score: 90 },
      ],
    },
  ];

  const metrics = calculateHistoryTrendMetrics(games, "Kasimir");
  assert.ok(metrics);
  assert.equal(metrics.gameCount, 2);
  assert.equal(metrics.averageScore, 95);
  assert.equal(metrics.scoreSlope, -10);
  assert.equal(metrics.actualWinRate, 0.25);
  assert.ok(Math.abs(metrics.expectedWinRate - (0.5 + 1 / 3) / 2) < 1e-12);
  assert.equal(metrics.averageRank, 2);
  assert.equal(metrics.expectedRank, 1.75);
});

function listRow(id: string, completedAt: string, withState = false) {
  const initialState = createGame({ humanCount: 2, botCount: 0, seed: 509 });
  const actor = currentActor(initialState);
  assert.ok(actor);
  const latestState = applyCommand(initialState, { type: "roll", playerId: actor.id });
  return {
    id,
    mode: "local",
    state_version: 1,
    human_count: 2,
    bot_count: 0,
    difficulty: null,
    latest_sequence: 1,
    client_started_at: "2026-08-01T12:00:00.000Z",
    completed_at: completedAt,
    final_stats: buildGameSummary(latestState),
    ...(withState ? { initial_state: initialState, latest_state: latestState } : {}),
  };
}

function trendRow(
  id: string,
  mode: "trainer" | "local",
  playerCount: number,
  completedAt: string,
  name: string,
  kind: "human" | "bot",
  score: number,
) {
  return {
    id,
    mode,
    player_count: playerCount,
    completed_at: completedAt,
    participant_name: name,
    participant_kind: kind,
    participant_score: score,
  };
}

function trendGame(
  id: string,
  mode: "trainer" | "local",
  playerCount: number,
  playerName: string,
): HistoryTrendGame {
  return {
    gameId: id,
    mode,
    playerCount,
    completedAt: "2026-08-01T12:00:00.000Z",
    players: [
      { name: playerName, kind: "human", score: 50 },
      { name: "Race 1", kind: "bot", score: 45 },
    ],
  };
}

function fakeSql(
  resolver: (query: string, values: unknown[]) => Record<string, unknown>[],
) {
  return (async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => resolver(strings.join("?"), values)) as never;
}
