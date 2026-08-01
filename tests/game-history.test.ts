import assert from "node:assert/strict";
import test from "node:test";

import {
  buildGameSummary,
  parseGameSyncPayload,
} from "../lib/game-history.ts";
import { applyCommand, createGame } from "../lib/qwixx.ts";

const gameId = "d58e59e2-7236-4c64-9c9d-9cc9d608f4ad";
const writeToken = "0123456789abcdefghijklmnopqrstuvwxyz_ABCDxyz";

test("trainer sync payloads preserve their complete initial state", () => {
  const game = createGame({ humanCount: 1, botCount: 2, seed: 211 });
  const payload = parseGameSyncPayload({
    gameId,
    writeToken,
    mode: "trainer",
    startedAt: "2026-08-01T12:00:00.000Z",
    initialState: game,
    latestState: game,
    latestSequence: 0,
    moves: [],
  });

  assert.ok(payload);
  assert.equal(payload.initialState.players.length, 3);
});

test("local multiplayer moves validate with sequence and actor metadata", () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 223 });
  const latest = applyCommand(initial, { type: "roll", playerId: "human-1" });
  const payload = parseGameSyncPayload({
    gameId,
    writeToken,
    mode: "local",
    startedAt: "2026-08-01T12:00:00.000Z",
    initialState: initial,
    latestState: latest,
    latestSequence: 1,
    moves: [
      {
        sequence: 1,
        command: { type: "roll", playerId: "human-1" },
        actorKind: "human",
        phase: "roll",
        roundNumber: 1,
        clientCreatedAt: "2026-08-01T12:00:01.000Z",
      },
    ],
  });

  assert.ok(payload);
  assert.equal(payload.moves[0].command.type, "roll");
});

test("sync validation rejects a forged actor kind", () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 227 });
  const latest = applyCommand(initial, { type: "roll", playerId: "human-1" });
  assert.equal(
    parseGameSyncPayload({
      gameId,
      writeToken,
      mode: "local",
      startedAt: "2026-08-01T12:00:00.000Z",
      initialState: initial,
      latestState: latest,
      latestSequence: 1,
      moves: [
        {
          sequence: 1,
          command: { type: "roll", playerId: "human-1" },
          actorKind: "bot",
          phase: "roll",
          roundNumber: 1,
          clientCreatedAt: "2026-08-01T12:00:01.000Z",
        },
      ],
    }),
    null,
  );
});

test("completed-game summaries include scores and human decision counts", () => {
  const game = createGame({ humanCount: 2, botCount: 0, seed: 229 });
  game.phase = "gameover";
  game.players[0].rows.red.marks = [0, 1, 2];
  game.players[0].penalties = 1;
  game.winnerIds = ["human-1"];

  const summary = buildGameSummary(game);
  assert.equal(summary.players[0].score, 1);
  assert.equal(summary.players[0].crosses, 3);
  assert.equal(summary.players[0].won, true);
});
