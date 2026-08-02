import assert from "node:assert/strict";
import test from "node:test";

import {
  buildHistoryExport,
  decodeHistoryCursor,
  encodeHistoryCursor,
  normalizeHistoryLimit,
  type HistoryGame,
} from "../lib/game-history-access.ts";
import { buildGameSummary } from "../lib/game-history.ts";
import { prepareReplay, replayStateAt } from "../lib/game-replay.ts";
import {
  applyCommand,
  botCommand,
  createGame,
  currentActor,
  strengthEstimate,
  type GameCommand,
} from "../lib/qwixx.ts";

const gameId = "d58e59e2-7236-4c64-9c9d-9cc9d608f4ad";

function gameFixture(stateVersion: 1 | 2 | 3 = 3): HistoryGame {
  const initialState = createGame({ humanCount: 2, botCount: 0, seed: 409 });
  initialState.version = stateVersion;
  const actor = currentActor(initialState);
  assert.ok(actor);
  const command = { type: "roll" as const, playerId: actor.id };
  const latestState = applyCommand(initialState, command);
  return {
    gameId,
    mode: "local",
    stateVersion: initialState.version,
    humanCount: 2,
    botCount: 0,
    difficulty: null,
    latestSequence: 1,
    startedAt: "2026-08-01T12:00:00.000Z",
    completedAt: "2026-08-01T12:10:00.000Z",
    finalStats: buildGameSummary(latestState),
    initialState,
    latestState,
    moves: [{
      sequence: 1,
      command,
      actorKind: "human",
      phase: initialState.phase,
      roundNumber: initialState.round,
      clientCreatedAt: "2026-08-01T12:01:00.000Z",
    }],
    snapshots: [
      { sequence: 0, state: initialState },
      { sequence: 1, state: latestState },
    ],
  };
}

function shadowGameFixture(): HistoryGame {
  const initialState = createGame({ humanCount: 1, botCount: 1, seed: 113 });
  let latestState = initialState;
  const moves: HistoryGame["moves"] = [];

  const apply = (command: GameCommand) => {
    const actor = latestState.players.find((player) => player.id === command.playerId)!;
    moves.push({
      sequence: moves.length + 1,
      command,
      actorKind: actor.kind,
      phase: latestState.phase,
      roundNumber: latestState.round,
      clientCreatedAt: `2026-08-01T12:01:0${moves.length}.000Z`,
    });
    latestState = applyCommand(latestState, command);
  };

  apply({ type: "roll", playerId: "human-1" });
  apply({ type: "pass", playerId: "human-1" });
  apply(botCommand(latestState)!);
  apply({ type: "pass", playerId: "human-1" });

  return {
    gameId,
    mode: "trainer",
    stateVersion: 3,
    humanCount: 1,
    botCount: 1,
    difficulty: "standard",
    latestSequence: moves.length,
    startedAt: "2026-08-01T12:00:00.000Z",
    completedAt: "2026-08-01T12:10:00.000Z",
    finalStats: buildGameSummary(latestState),
    initialState,
    latestState,
    moves,
    snapshots: [
      { sequence: 0, state: initialState },
      { sequence: moves.length, state: latestState },
    ],
  };
}

test("history cursors round-trip and invalid cursors fail closed", () => {
  const cursor = {
    completedAt: "2026-08-01T12:10:00.000Z",
    gameId,
  };
  assert.deepEqual(decodeHistoryCursor(encodeHistoryCursor(cursor)), cursor);
  assert.equal(decodeHistoryCursor("not-a-cursor"), null);
  assert.equal(normalizeHistoryLimit("100"), 25);
  assert.equal(normalizeHistoryLimit("0"), 1);
  assert.equal(normalizeHistoryLimit("nope"), 10);
});

test("replay derives state from commands and accepts only matching snapshots", () => {
  const game = gameFixture();
  game.snapshots.push({ sequence: 1, state: game.initialState });
  const replay = prepareReplay(game);
  assert.equal(replay.supported, true);
  assert.deepEqual(replay.validSnapshotSequences, [0, 1]);
  assert.deepEqual(replayStateAt(replay, 0), game.initialState);
  assert.deepEqual(replayStateAt(replay, 1), game.latestState);
});

test("replay supports state v1, v2, and current v3 command streams", () => {
  for (const stateVersion of [1, 2, 3] as const) {
    const replay = prepareReplay(gameFixture(stateVersion));
    assert.equal(replay.supported, true);
    assert.equal(replay.error, null);
  }
});

test("replay deterministically reconstructs the v3 shadow table", () => {
  const game = shadowGameFixture();
  const replay = prepareReplay(game);
  const finalState = replayStateAt(replay, game.latestSequence);

  assert.equal(replay.supported, true);
  assert.deepEqual(finalState, game.latestState);
  assert.equal(strengthEstimate(finalState!, "human-1").shadowScore, 1);
});

test("replay rejects gaps, corrupt final state, and unsupported versions", () => {
  const gap = gameFixture();
  gap.moves[0].sequence = 2;
  assert.match(prepareReplay(gap).error ?? "", /incomplete/);

  const corrupt = gameFixture();
  corrupt.latestState = corrupt.initialState;
  assert.match(prepareReplay(corrupt).error ?? "", /final state/);

  const unsupported = gameFixture();
  unsupported.stateVersion = 4;
  assert.match(prepareReplay(unsupported).error ?? "", /newer replay format/);
});

test("per-game export is versioned and excludes account and cache fields", () => {
  const exported = buildHistoryExport(gameFixture(), "2026-08-01T13:00:00.000Z");
  assert.equal(exported.exportVersion, 1);
  assert.equal(exported.format, "qwixx-strength-lab-game");
  assert.equal(exported.game.commands.length, 1);
  assert.equal("snapshots" in exported.game, false);
  assert.equal("latestState" in exported.game, false);
  assert.equal("ownerUserId" in exported.game, false);
  assert.equal("ownerEmail" in exported.game, false);
});
