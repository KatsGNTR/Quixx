import assert from "node:assert/strict";
import test from "node:test";

import {
  advanceAutomationsWithTrace,
  advanceBots,
  advanceBotsWithTrace,
  applyCommand,
  botCommand,
  createGame,
  currentActor,
  deserializeGame,
  expectedRollsToLockable,
  legalOptions,
  playerScore,
  previewColorOptions,
  serializeGame,
  strengthEstimate,
} from "../lib/qwixx.ts";
import { seatBalancedStrategies } from "../scripts/benchmark-constellations.ts";
import {
  automaticTurnFeedbackCopy,
  selectGameFeedbackLayer,
  TURN_RESOLUTION_FEEDBACK_MS,
} from "../app/game-feedback.ts";

function roll(game: ReturnType<typeof createGame>) {
  return applyCommand(game, { type: "roll", playerId: game.players[game.activeIndex].id });
}

function exhaustRows(player: ReturnType<typeof createGame>["players"][number]) {
  for (const row of Object.values(player.rows)) row.marks = Array.from({ length: 11 }, (_, index) => index);
}

test("passing both actions gives the active player one penalty", () => {
  let game = createGame({ humanCount: 1, botCount: 0, seed: 11 });
  game = roll(game);
  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  assert.equal(game.phase, "color");
  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  assert.equal(game.players[0].penalties, 1);
  assert.equal(game.round, 2);
});

test("unavailable human actions auto-pass and collapse an empty active turn to a failed notice", () => {
  const game = roll(createGame({ humanCount: 1, botCount: 0, seed: 12 }));
  exhaustRows(game.players[0]);

  const result = advanceAutomationsWithTrace(game);

  assert.deepEqual(result.steps.map((step) => step.command), [
    { type: "pass", playerId: "human-1" },
    { type: "pass", playerId: "human-1" },
  ]);
  assert.deepEqual(result.notices.map((notice) => notice.outcome), ["failed"]);
  assert.equal(result.notices[0]?.phase, "color");
  assert.equal(result.state.players[0].penalties, 1);
  assert.equal(result.state.phase, "roll");
});

test("automatic-turn presentation says Wasted and precedes the winner ceremony", () => {
  assert.deepEqual(
    automaticTurnFeedbackCopy({ outcome: "failed", phase: "color" }),
    { label: "Wasted", detail: "Fehlwurf" },
  );
  assert.deepEqual(
    automaticTurnFeedbackCopy({ outcome: "skipped", phase: "white" }),
    { label: "Skipped", detail: "white action" },
  );
  assert.equal(TURN_RESOLUTION_FEEDBACK_MS, 1_600);
  assert.equal(selectGameFeedbackLayer("gameover", true), "turn-resolution");
  assert.equal(selectGameFeedbackLayer("gameover", false), "endgame");
  assert.equal(selectGameFeedbackLayer("color", false), null);
});

test("an unavailable colored action skips without a penalty after a white mark", () => {
  const game = createGame({ humanCount: 1, botCount: 0, seed: 13 });
  game.phase = "color";
  game.activeMarkedThisTurn = true;
  exhaustRows(game.players[0]);

  const result = advanceAutomationsWithTrace(game);

  assert.deepEqual(result.steps.map((step) => step.command), [
    { type: "pass", playerId: "human-1" },
  ]);
  assert.equal(result.notices[0]?.outcome, "skipped");
  assert.equal(result.notices[0]?.phase, "color");
  assert.equal(result.state.players[0].penalties, 0);
});

test("automatic resolution clears consecutive unavailable white actions", () => {
  const game = roll(createGame({ humanCount: 2, botCount: 0, seed: 14 }));
  for (const player of game.players) exhaustRows(player);

  const result = advanceAutomationsWithTrace(game);

  assert.deepEqual(result.steps.map((step) => step.command), [
    { type: "pass", playerId: "human-1" },
    { type: "pass", playerId: "human-2" },
    { type: "pass", playerId: "human-1" },
  ]);
  assert.deepEqual(
    result.notices.map(({ playerId, outcome }) => ({ playerId, outcome })),
    [
      { playerId: "human-2", outcome: "skipped" },
      { playerId: "human-1", outcome: "failed" },
    ],
  );
});

test("an unavailable simultaneous white action skips without waiting for another human", () => {
  const game = roll(createGame({ humanCount: 2, botCount: 0, seed: 16 }));
  exhaustRows(game.players[1]);
  assert.ok(legalOptions(game, "human-1").some((option) => option.type === "mark"));

  const result = advanceAutomationsWithTrace(game);

  assert.deepEqual(result.steps.map((step) => step.command), [
    { type: "pass", playerId: "human-2" },
  ]);
  assert.deepEqual(result.state.whitePending, [0]);
  assert.equal(result.notices[0]?.playerId, "human-2");
  assert.equal(result.notices[0]?.outcome, "skipped");
});

test("automatic resolution stops when a human has a legal mark", () => {
  const game = roll(createGame({ humanCount: 1, botCount: 0, seed: 15 }));
  assert.ok(legalOptions(game, "human-1").some((option) => option.type === "mark"));

  const result = advanceAutomationsWithTrace(game);

  assert.equal(result.state, game);
  assert.deepEqual(result.steps, []);
  assert.deepEqual(result.notices, []);
});

test("a mark cannot move backward in a row", () => {
  let game = createGame({ humanCount: 1, botCount: 0, seed: 8 });
  game = roll(game);
  game.dice.white = [3, 4];
  game = applyCommand(game, { type: "mark", playerId: "human-1", color: "red", value: 7 });
  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  game.dice.white = [2, 3];
  const options = legalOptions(game, "human-1");
  assert.equal(options.some((option) => option.color === "red" && option.value === 5), false);
});

test("row score uses triangular scoring and includes the lock cross", () => {
  const game = createGame({ humanCount: 1, botCount: 0, seed: 4 });
  game.players[0].rows.red.marks = [0, 1, 2, 3, 4, 10];
  game.players[0].rows.red.lockMarked = true;
  assert.equal(playerScore(game.players[0]), 28);
});

test("serialized state is round-trip safe for multiplayer transport", () => {
  const game = createGame({ humanCount: 3, botCount: 0, seed: 21 });
  const restored = deserializeGame(serializeGame(game));
  assert.deepEqual(restored, game);
});

test("players receive distinct matte accents and optional names", () => {
  const game = createGame({
    humanCount: 3,
    botCount: 0,
    humanNames: ["Lin", "", "Mara"],
    seed: 31,
  });
  assert.deepEqual(game.players.map((player) => player.name), ["Lin", "Player 2", "Mara"]);
  assert.deepEqual(game.players.map((player) => player.accent), ["plum", "teal", "ochre"]);
});

test("random starting seats are deterministic and opt-in", () => {
  const stable = createGame({ humanCount: 1, botCount: 2, seed: 31 });
  const first = createGame({ humanCount: 1, botCount: 2, seed: 31, randomizeStart: true });
  const second = createGame({ humanCount: 1, botCount: 2, seed: 31, randomizeStart: true });

  assert.equal(stable.activeIndex, 0);
  assert.equal(stable.rngSeed, 31);
  assert.equal(first.activeIndex, second.activeIndex);
  assert.equal(first.rngSeed, second.rngSeed);
  assert.equal(first.events[0]?.text, `${first.players[first.activeIndex].name} starts as the active player.`);
});

test("random starting seats can select every seat at two, three, and four player tables", () => {
  for (const playerCount of [2, 3, 4]) {
    const seats = new Set<number>();
    for (let seed = 1; seed <= 512; seed += 1) {
      seats.add(createGame({
        humanCount: playerCount,
        botCount: 0,
        seed,
        randomizeStart: true,
      }).activeIndex);
    }
    assert.deepEqual(seats, new Set(Array.from({ length: playerCount }, (_, index) => index)));
  }
});

test("a bot-first randomized trainer opening retains its command trace", () => {
  let initial = createGame({ humanCount: 1, botCount: 2, seed: 1, randomizeStart: true });
  for (let seed = 2; initial.players[initial.activeIndex].kind !== "bot"; seed += 1) {
    initial = createGame({ humanCount: 1, botCount: 2, seed, randomizeStart: true });
  }

  const openingBot = initial.players[initial.activeIndex];
  const result = advanceAutomationsWithTrace(initial);

  assert.equal(openingBot.kind, "bot");
  assert.deepEqual(result.steps[0]?.command, { type: "roll", playerId: openingBot.id });
  assert.equal(result.steps[0]?.beforePhase, "roll");
  assert.equal(result.steps[0]?.beforeRound, 1);
  assert.equal(result.state.phase, "white");
  assert.equal(currentActor(result.state)?.kind, "human");
});

test("multiple players can lock the same row during the simultaneous white action", () => {
  let game = createGame({ humanCount: 2, botCount: 0, seed: 15 });
  game = roll(game);
  game.dice.white = [6, 6];
  for (const player of game.players) {
    player.rows.red.marks = [0, 1, 2, 3, 4];
  }
  game = applyCommand(game, { type: "mark", playerId: "human-1", color: "red", value: 12 });
  assert.deepEqual(game.pendingWhiteLocks, ["red"]);
  assert.equal(game.lockedRows.length, 0);
  const secondOptions = legalOptions(game, "human-2");
  assert.equal(secondOptions.some((option) => option.color === "red" && option.value === 12), true);
  game = applyCommand(game, { type: "mark", playerId: "human-2", color: "red", value: 12 });
  assert.deepEqual(game.lockedRows, ["red"]);
  assert.equal(game.players[0].rows.red.lockMarked, true);
  assert.equal(game.players[1].rows.red.lockMarked, true);
});

test("active player can preview legal colored options during the white action", () => {
  const game = roll(createGame({ humanCount: 1, botCount: 0, seed: 42 }));
  game.dice.white = [2, 6];
  game.dice.colored = { red: 6, yellow: 5, green: 2, blue: 1 };
  game.players[0].rows.green.marks = [0, 1, 2, 3, 4];
  game.pendingWhiteLocks = ["yellow"];

  const options = previewColorOptions(game, "human-1");
  const cells = new Set(options.map((option) => `${option.color}-${option.value}`));

  assert.deepEqual(cells, new Set(["red-8", "green-4", "blue-3", "blue-7"]));
  assert.equal(cells.has("red-12"), false, "the end field still needs five prior marks");
  assert.equal([...cells].some((cell) => cell.startsWith("yellow-")), false, "pending locks close before the color action");
});

test("human players may resolve the white action in any order", () => {
  let game = createGame({ humanCount: 3, botCount: 0, seed: 55 });
  game = roll(game);
  game.dice.white = [3, 4];

  game = applyCommand(game, { type: "mark", playerId: "human-3", color: "red", value: 7 });
  assert.deepEqual(game.whitePending, [0, 1]);
  assert.deepEqual(game.players[2].rows.red.marks, [5]);

  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  assert.deepEqual(game.whitePending, [1]);
  game = applyCommand(game, { type: "pass", playerId: "human-2" });
  assert.equal(game.phase, "color");
  assert.equal(game.activeIndex, 0);
});

test("a new active player must roll manually before options become available", () => {
  let game = createGame({ humanCount: 2, botCount: 0, seed: 77 });
  assert.equal(game.phase, "roll");
  assert.deepEqual(game.whitePending, []);
  assert.deepEqual(legalOptions(game, "human-1"), []);

  game = roll(game);
  assert.equal(game.phase, "white");
  assert.deepEqual(game.whitePending, [0, 1]);

  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  game = applyCommand(game, { type: "pass", playerId: "human-2" });
  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  assert.equal(game.phase, "roll");
  assert.equal(game.activeIndex, 1);
  assert.deepEqual(game.whitePending, []);
  assert.deepEqual(legalOptions(game, "human-2"), []);
});

test("the race-to-lock table reproduces the published Markov states", () => {
  assert.equal(expectedRollsToLockable({ marks: [], lockMarked: false }), 26.2);
  assert.equal(expectedRollsToLockable({ marks: [0], lockMarked: false }), 17.17);
  assert.equal(expectedRollsToLockable({ marks: [5], lockMarked: false }), 46.2);
  assert.equal(expectedRollsToLockable({ marks: [0, 1, 2, 3, 4], lockMarked: false }), 0);
});

test("race-to-lock accepts an efficient opening but rejects an opening seven", () => {
  const efficient = createGame({
    humanCount: 0,
    botCount: 2,
    difficulty: "expert",
    botStrategies: ["heuristic-v2", "race-to-lock"],
    seed: 91,
  });
  efficient.phase = "white";
  efficient.whitePending = [1];
  efficient.dice.white = [2, 3];
  assert.deepEqual(botCommand(efficient), {
    type: "mark",
    playerId: "bot-2",
    color: "red",
    value: 5,
  });

  const expensive = deserializeGame(serializeGame(efficient));
  expensive.dice.white = [3, 4];
  assert.deepEqual(botCommand(expensive), { type: "pass", playerId: "bot-2" });
});

test("explicit bot strategies are preserved when serialized", () => {
  const game = createGame({
    humanCount: 0,
    botCount: 2,
    botStrategies: ["heuristic-v2", "race-to-lock"],
    seed: 101,
  });
  assert.deepEqual(
    game.players.map((player) => player.botStrategy),
    ["heuristic-v2", "race-to-lock"],
  );
  assert.deepEqual(deserializeGame(serializeGame(game)), game);
});

test("trainer bots default to Race-to-Lock", () => {
  const game = createGame({ humanCount: 1, botCount: 2, seed: 103 });
  assert.deepEqual(
    game.players.filter((player) => player.kind === "bot").map((player) => player.botStrategy),
    ["race-to-lock", "race-to-lock"],
  );
});

test("trainer supports one to three selectable bots", () => {
  for (const botCount of [1, 2, 3]) {
    const game = createGame({ humanCount: 1, botCount, seed: 104 + botCount });
    assert.equal(game.players.filter((player) => player.kind === "human").length, 1);
    assert.equal(game.players.filter((player) => player.kind === "bot").length, botCount);
  }
});

test("the provisional Race seat-shadow signal is explicitly versioned", () => {
  const game = createGame({ humanCount: 1, botCount: 1, seed: 108 });
  const signal = strengthEstimate(game, "human-1");
  assert.equal(game.version, 4);
  assert.equal(game.shadowReference, undefined);
  assert.equal(game.seatShadow?.player.kind, "bot");
  assert.equal(game.seatShadow?.player.difficulty, "expert");
  assert.equal(game.seatShadow?.player.botStrategy, "race-to-lock");
  assert.deepEqual(deserializeGame(serializeGame(game)), game);
  assert.equal(signal.version, "training-signal-v4");
  assert.equal(signal.playerScore, 0);
  assert.equal(signal.shadowScore, 0);
  assert.equal(signal.shadowFinished, false);
  assert.equal(signal.scoreRatio, null);
  assert.equal(signal.scoreDifference, 0);
  assert.equal(signal.decisions, 0);
  assert.equal(signal.confidence, 0);
});

test("the Race seat-shadow score ratio can exceed one hundred percent", () => {
  const game = createGame({
    humanCount: 1,
    botCount: 3,
    botStrategies: ["race-to-lock", "race-to-lock", "heuristic-v2"],
    seed: 109,
  });
  game.players[0].rows.red.marks = [0, 1, 2, 3];
  game.players[1].rows.red.marks = [0, 1, 2, 3, 4, 5, 6];
  game.players[2].rows.red.marks = [0, 1, 2, 3, 4, 5];
  game.players[3].rows.red.marks = [0, 1, 2, 3, 4];
  game.seatShadow!.player.rows.red.marks = [0, 1];

  const signal = strengthEstimate(game, "human-1");

  assert.equal(signal.playerScore, 10);
  assert.equal(signal.shadowScore, 3);
  assert.equal(signal.scoreRatio, 10 / 3);
  assert.equal(signal.scoreDifference, 7);
  assert.ok(signal.scoreRatio > 1);
});

test("local games do not invent a Race seat shadow", () => {
  const game = createGame({ humanCount: 2, botCount: 0, seed: 111 });
  game.players[0].rows.red.marks = [0, 1, 2];

  const signal = strengthEstimate(game, "human-1");

  assert.equal(signal.playerScore, 6);
  assert.equal(signal.shadowScore, null);
  assert.equal(signal.scoreRatio, null);
  assert.equal(signal.scoreDifference, null);
});

test("the Race seat shadow uses the live decision window without replaying opponents", () => {
  let game = createGame({ humanCount: 1, botCount: 1, seed: 113 });
  game = applyCommand(game, { type: "roll", playerId: "human-1" });

  const mark = legalOptions(game, "human-1").find((option) => option.type === "mark");
  assert.ok(mark?.color && mark.value);

  const passed = applyCommand(game, { type: "pass", playerId: "human-1" });
  const marked = applyCommand(game, {
    type: "mark",
    playerId: "human-1",
    color: mark.color,
    value: mark.value,
  });

  assert.deepEqual(passed.seatShadow, marked.seatShadow);
  assert.notDeepEqual(passed.players[0].rows, marked.players[0].rows);

  const shadowBeforeOpponent = passed.seatShadow?.player;
  const opponentCommand = botCommand(passed);
  assert.ok(opponentCommand);
  const afterOpponent = applyCommand(passed, opponentCommand);
  assert.deepEqual(afterOpponent.seatShadow?.player, shadowBeforeOpponent);
  assert.deepEqual(afterOpponent.dice, passed.dice);

  game = advanceBots(passed);
  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  assert.equal(playerScore(game.players[0]), -5);
  assert.equal(strengthEstimate(game, "human-1").shadowScore, 1);
});

test("the Seat shadow does not mirror a live human lock onto its private sheet", () => {
  let game = createGame({ humanCount: 1, botCount: 1, seed: 116 });
  game.phase = "white";
  game.whitePending = [0, 1];
  game.dice.white = [6, 6];
  game.players[0].rows.red.marks = [0, 1, 2, 3, 4];

  game = applyCommand(game, {
    type: "mark",
    playerId: "human-1",
    color: "red",
    value: 12,
  });
  assert.deepEqual(game.pendingWhiteLocks, ["red"]);
  assert.deepEqual(game.seatShadow?.player.rows.red.marks, []);

  game = applyCommand(game, { type: "pass", playerId: "bot-1" });
  assert.deepEqual(game.lockedRows, ["red"]);
  assert.deepEqual(game.seatShadow?.player.rows.red.marks, []);
});

test("a private Seat-shadow lock never changes the live table", () => {
  let game = createGame({ humanCount: 1, botCount: 1, seed: 118 });
  game.phase = "white";
  game.whitePending = [0, 1];
  game.dice.white = [6, 6];
  game.seatShadow!.player.rows.red.marks = [0, 1, 2, 3, 4];

  game = applyCommand(game, { type: "pass", playerId: "human-1" });
  assert.equal(game.seatShadow?.player.rows.red.lockMarked, true);
  assert.deepEqual(game.pendingWhiteLocks, []);
  assert.deepEqual(game.lockedRows, []);

  game = applyCommand(game, { type: "pass", playerId: "bot-1" });
  assert.deepEqual(game.lockedRows, []);
});

test("a trainer game with a Race seat shadow reaches a deterministic terminal state", () => {
  let game = createGame({ humanCount: 1, botCount: 2, seed: 115 });

  for (let guard = 0; guard < 200 && game.phase !== "gameover"; guard += 1) {
    game = advanceBots(game);
    if (game.phase === "gameover") break;
    const actor = currentActor(game);
    assert.equal(actor?.kind, "human");
    game = applyCommand(
      game,
      game.phase === "roll"
        ? { type: "roll", playerId: actor!.id }
        : { type: "pass", playerId: actor!.id },
    );
  }

  assert.equal(game.phase, "gameover");
  assert.ok(game.seatShadow);
  assert.equal(game.seatShadow.finished, true);
  assert.equal(game.shadowReference, undefined);
  assert.equal(strengthEstimate(game, "human-1").shadowFinished, true);
  assert.deepEqual(deserializeGame(serializeGame(game)), game);
});

test("human move review uses Race-to-Lock as its reference", () => {
  let game = createGame({ humanCount: 1, botCount: 0, seed: 110 });
  game.phase = "white";
  game.whitePending = [0];
  game.dice.white = [3, 4];

  game = applyCommand(game, {
    type: "mark",
    playerId: "human-1",
    color: "red",
    value: 7,
  });

  const review = game.assessments["human-1"].at(-1);
  assert.equal(review?.chosen, "red 7");
  assert.equal(review?.best, "pass");
  assert.equal(review?.referenceStrategy, "race-to-lock");
  assert.equal(review?.signalVersion, "training-signal-v4");
});

test("version 3 replay retains its parallel-shadow move-review metadata", () => {
  let game = createGame({ humanCount: 1, botCount: 0, seed: 117 });
  game.version = 3;
  game.phase = "white";
  game.whitePending = [0];
  game.dice.white = [3, 4];

  game = applyCommand(game, {
    type: "mark",
    playerId: "human-1",
    color: "red",
    value: 7,
  });

  assert.equal(game.assessments["human-1"].at(-1)?.signalVersion, "training-signal-v3");
});

test("version 2 replay retains its Race move-review metadata", () => {
  let game = createGame({ humanCount: 1, botCount: 0, seed: 114 });
  game.version = 2;
  game.phase = "white";
  game.whitePending = [0];
  game.dice.white = [3, 4];

  game = applyCommand(game, {
    type: "mark",
    playerId: "human-1",
    color: "red",
    value: 7,
  });

  assert.equal(game.assessments["human-1"].at(-1)?.signalVersion, "training-signal-v2");
});

test("legacy v1 states preserve the original move-review shape", () => {
  let game = createGame({ humanCount: 1, botCount: 0, seed: 112 });
  game.version = 1;
  game.phase = "white";
  game.whitePending = [0];
  game.dice.white = [3, 4];

  game = applyCommand(game, {
    type: "mark",
    playerId: "human-1",
    color: "red",
    value: 7,
  });

  const review = game.assessments["human-1"].at(-1);
  assert.deepEqual(Object.keys(review ?? {}), [
    "round",
    "phase",
    "chosen",
    "best",
    "quality",
    "loss",
  ]);
  assert.equal(review?.referenceStrategy, undefined);
  assert.equal(review?.signalVersion, undefined);
});

test("bot advancement exposes every applied command for durable game logs", () => {
  const game = createGame({ humanCount: 1, botCount: 1, seed: 107 });
  game.activeIndex = 1;
  const result = advanceBotsWithTrace(game);

  assert.equal(result.steps.length, 1);
  assert.deepEqual(result.steps[0].command, { type: "roll", playerId: "bot-1" });
  assert.equal(result.steps.at(-1)?.state, result.state);
  assert.equal(result.state.phase, "white");
  assert.equal(result.state.activeIndex, 1);
  assert.ok(result.steps.every((step) => step.command.playerId === "bot-1"));
});

test("constellation benchmarks rotate through every seat combination", () => {
  const patterns = Array.from({ length: 6 }, (_, game) =>
    seatBalancedStrategies(4, 2, game).join(","),
  );
  assert.equal(new Set(patterns).size, 6);
  for (let seat = 0; seat < 4; seat += 1) {
    assert.equal(
      patterns.filter((pattern) => pattern.split(",")[seat] === "race-to-lock").length,
      3,
    );
  }
});

test("heuristic V2 beats the original heuristic in a fixed seat-swapped sample", () => {
  let v2WinPoints = 0;
  const games = 256;
  for (let seed = 1; seed <= games / 2; seed += 1) {
    for (let swap = 0; swap < 2; swap += 1) {
      const strategies = swap === 0
        ? (["heuristic-v2", "heuristic-v1"] as const)
        : (["heuristic-v1", "heuristic-v2"] as const);
      const game = advanceBots(
        createGame({
          humanCount: 0,
          botCount: 2,
          difficulty: "expert",
          botStrategies: [...strategies],
          seed,
        }),
      );
      const scores = game.players.map(playerScore);
      const v2Seat = strategies.indexOf("heuristic-v2");
      const legacySeat = 1 - v2Seat;
      if (scores[v2Seat] > scores[legacySeat]) v2WinPoints += 1;
      else if (scores[v2Seat] === scores[legacySeat]) v2WinPoints += 0.5;
    }
  }
  assert.ok(v2WinPoints / games > 0.6);
});
