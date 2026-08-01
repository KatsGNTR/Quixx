import assert from "node:assert/strict";
import test from "node:test";

import { chatGPTUserFromHeaders } from "../lib/chatgpt-user.ts";
import { decodeHistoryCursor } from "../lib/game-history-access.ts";
import {
  deleteOwnedCompletedGame,
  listOwnedCompletedGames,
  loadOwnedCompletedGame,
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

function fakeSql(
  resolver: (query: string, values: unknown[]) => Record<string, unknown>[],
) {
  return (async (
    strings: TemplateStringsArray,
    ...values: unknown[]
  ) => resolver(strings.join("?"), values)) as never;
}
