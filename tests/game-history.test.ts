import assert from "node:assert/strict";
import test from "node:test";

import {
  buildGameSummary,
  parseGameSyncPayload,
  type GameSyncPayload,
} from "../lib/game-history.ts";
import {
  GameHistoryRecorder,
  type GameHistorySyncStatus,
  xhrHistoryFetch,
} from "../lib/game-history-client.ts";
import { applyCommand, createGame, type GameState } from "../lib/qwixx.ts";

const gameId = "d58e59e2-7236-4c64-9c9d-9cc9d608f4ad";
const writeToken = "0123456789abcdefghijklmnopqrstuvwxyz_ABCDxyz";

function legacyParallelGame(seed: number): GameState {
  const state = createGame({ humanCount: 1, botCount: 1, seed });
  const shadowState = createGame({ humanCount: 1, botCount: 1, seed });
  state.version = 3;
  shadowState.version = 2;
  delete state.seatShadow;
  delete shadowState.seatShadow;
  const shadowPlayer = shadowState.players[0];
  shadowPlayer.name = "Race shadow";
  shadowPlayer.kind = "bot";
  shadowPlayer.difficulty = "expert";
  shadowPlayer.botStrategy = "race-to-lock";
  shadowState.events = [{ id: 1, text: "Race shadow starts as the active player." }];
  state.shadowReference = {
    playerId: "human-1",
    strategy: "race-to-lock",
    state: shadowState,
  };
  return state;
}

async function waitFor(predicate: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  assert.fail("Timed out waiting for asynchronous history work.");
}

test("initial-only sync payloads are rejected", () => {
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

  assert.equal(payload, null);
});

test("recorder waits for the first command and preserves the initial state", async () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 213 });
  const command = { type: "roll" as const, playerId: "human-1" };
  const latest = applyCommand(initial, command);
  const requests: GameSyncPayload[] = [];
  const statuses: GameHistorySyncStatus[] = [];

  const recorder = new GameHistoryRecorder(initial, "local", {
    fetcher: async (_input, init) => {
      requests.push(JSON.parse(String(init?.body)) as GameSyncPayload);
      return Response.json({ saved: true });
    },
    onStatusChange: (status) => statuses.push(status),
  });

  await Promise.resolve();
  assert.equal(requests.length, 0);
  assert.equal(recorder.getStatus(), "waiting");

  recorder.record([
    {
      command,
      beforePhase: initial.phase,
      beforeRound: initial.round,
      state: latest,
    },
  ]);
  await waitFor(() => statuses.at(-1) === "saved");

  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].initialState, initial);
  assert.equal(requests[0].latestSequence, 1);
  assert.deepEqual(requests[0].moves.map((move) => move.sequence), [1]);
  assert.deepEqual(statuses, ["saving", "saved"]);
});

test("regular sync does not use the browser page-exit keepalive channel", async () => {
  const initial = createGame({ humanCount: 1, botCount: 2, seed: 214 });
  const command = { type: "roll" as const, playerId: "human-1" };
  let requestInit: RequestInit | undefined;
  const recorder = new GameHistoryRecorder(initial, "trainer", {
    fetcher: async (_input, init) => {
      requestInit = init;
      return Response.json({ saved: true });
    },
  });

  recorder.record([
    {
      command,
      beforePhase: initial.phase,
      beforeRound: initial.round,
      state: applyCommand(initial, command),
    },
  ]);
  await waitFor(() => recorder.getStatus() === "saved");

  assert.equal(requestInit?.keepalive, undefined);
});

test("the default browser transport sends JSON through XMLHttpRequest and returns its status", async () => {
  const headers = new Map<string, string>();
  let method = "";
  let url = "";
  let asynchronous = false;
  let body: string | null = null;
  const request = {
    status: 202,
    statusText: "Accepted",
    responseText: '{"saved":true}',
    timeout: 0,
    onload: null as (() => void) | null,
    onerror: null as (() => void) | null,
    onabort: null as (() => void) | null,
    ontimeout: null as (() => void) | null,
    open(nextMethod: string, nextUrl: string, nextAsynchronous: boolean) {
      method = nextMethod;
      url = nextUrl;
      asynchronous = nextAsynchronous;
    },
    setRequestHeader(name: string, value: string) {
      headers.set(name, value);
    },
    send(nextBody: string | null) {
      body = nextBody;
      queueMicrotask(() => request.onload?.());
    },
  };

  const response = await xhrHistoryFetch(
    "/api/games/sync",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"gameId":"example"}',
      credentials: "same-origin",
    },
    () => request as unknown as XMLHttpRequest,
  );

  assert.equal(method, "POST");
  assert.equal(url, "/api/games/sync");
  assert.equal(asynchronous, true);
  assert.equal(request.timeout, 30_000);
  assert.equal(headers.get("content-type"), "application/json");
  assert.equal(body, '{"gameId":"example"}');
  assert.equal(response.status, 202);
  assert.equal(await response.json().then((value) => value.saved), true);
});

test("new moves get an immediate beacon safety copy while acknowledged sync is pending", async () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 224 });
  const command = { type: "roll" as const, playerId: "human-1" };
  const beaconPayloads: GameSyncPayload[] = [];
  let releaseRequest: (() => void) | null = null;
  const requestBlocked = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });
  const recorder = new GameHistoryRecorder(initial, "local", {
    fetcher: async () => {
      await requestBlocked;
      return Response.json({ saved: true });
    },
    sendBeacon: (_url, data) => {
      void data.text().then((body) => {
        beaconPayloads.push(JSON.parse(body) as GameSyncPayload);
      });
      return true;
    },
  });

  recorder.record([
    {
      command,
      beforePhase: initial.phase,
      beforeRound: initial.round,
      state: applyCommand(initial, command),
    },
  ]);
  await waitFor(() => beaconPayloads.length === 1);

  assert.deepEqual(beaconPayloads[0].moves.map((move) => move.sequence), [1]);
  assert.equal(beaconPayloads[0].latestSequence, 1);
  assert.ok(releaseRequest);
  releaseRequest();
  await waitFor(() => recorder.getStatus() === "saved");
});

test("a retired recorder drains every ordered batch before disposal", async () => {
  const initial = createGame({ humanCount: 1, botCount: 2, seed: 216 });
  const payloads: GameSyncPayload[] = [];
  let releaseFirstRequest: (() => void) | null = null;
  const firstRequestBlocked = new Promise<void>((resolve) => {
    releaseFirstRequest = resolve;
  });
  const recorder = new GameHistoryRecorder(initial, "trainer", {
    fetcher: async (_input, init) => {
      payloads.push(JSON.parse(String(init?.body)) as GameSyncPayload);
      if (payloads.length === 1) await firstRequestBlocked;
      return Response.json({ saved: true });
    },
  });
  const steps = Array.from({ length: 130 }, () => ({
    command: { type: "roll" as const, playerId: "human-1" },
    beforePhase: initial.phase,
    beforeRound: initial.round,
    state: initial,
  }));

  recorder.record(steps);
  await waitFor(() => payloads.length === 1);
  recorder.retire();
  assert.ok(releaseFirstRequest);
  releaseFirstRequest();
  await waitFor(() => payloads.length === 3);

  assert.deepEqual(
    payloads.map((payload) => payload.moves.length),
    [64, 64, 2],
  );
  assert.deepEqual(
    payloads.map((payload) => [
      payload.moves[0].sequence,
      payload.moves.at(-1)?.sequence,
    ]),
    [
      [1, 64],
      [65, 128],
      [129, 130],
    ],
  );
});

test("page exit does not create an empty session", () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 215 });
  let beaconCount = 0;
  const recorder = new GameHistoryRecorder(initial, "local", {
    sendBeacon: () => {
      beaconCount += 1;
      return true;
    },
  });

  recorder.flushOnPageHide();
  assert.equal(beaconCount, 0);
});

test("transient failures retry the identical ordered batch", async () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 217 });
  const command = { type: "roll" as const, playerId: "human-1" };
  const latest = applyCommand(initial, command);
  const bodies: string[] = [];
  const statuses: GameHistorySyncStatus[] = [];
  let requestCount = 0;
  let retry: (() => void) | null = null;

  const recorder = new GameHistoryRecorder(initial, "local", {
    fetcher: async (_input, init) => {
      requestCount += 1;
      bodies.push(String(init?.body));
      return Response.json(
        { saved: requestCount > 1 },
        { status: requestCount > 1 ? 200 : 503 },
      );
    },
    scheduleRetry: (callback) => {
      retry = callback;
      return 1 as unknown as ReturnType<typeof setTimeout>;
    },
    cancelRetry: () => undefined,
    onStatusChange: (status) => statuses.push(status),
  });

  recorder.record([
    {
      command,
      beforePhase: initial.phase,
      beforeRound: initial.round,
      state: latest,
    },
  ]);
  await waitFor(() => statuses.includes("retrying"));
  assert.ok(retry);
  const retryNow = retry as () => void;
  retryNow();
  await waitFor(() => statuses.at(-1) === "saved");

  assert.equal(requestCount, 2);
  assert.equal(bodies[0], bodies[1]);
  assert.deepEqual(statuses, ["saving", "retrying", "saved"]);
});

test("persistent failures surface an unavailable state while retries continue", async () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 218 });
  const command = { type: "roll" as const, playerId: "human-1" };
  const statuses: GameHistorySyncStatus[] = [];
  let requestCount = 0;
  let retry: (() => void) | null = null;

  const recorder = new GameHistoryRecorder(initial, "local", {
    fetcher: async () => {
      requestCount += 1;
      return Response.json({ saved: false }, { status: 503 });
    },
    scheduleRetry: (callback) => {
      retry = callback;
      return 1 as unknown as ReturnType<typeof setTimeout>;
    },
    cancelRetry: () => undefined,
    onStatusChange: (status) => statuses.push(status),
  });

  recorder.record([
    {
      command,
      beforePhase: initial.phase,
      beforeRound: initial.round,
      state: applyCommand(initial, command),
    },
  ]);

  for (let expectedRequests = 1; expectedRequests < 5; expectedRequests += 1) {
    await waitFor(() => requestCount === expectedRequests && retry !== null);
    const retryNow = retry as () => void;
    retry = null;
    retryNow();
  }
  await waitFor(() => recorder.getStatus() === "unavailable");

  assert.equal(requestCount, 5);
  assert.equal(statuses.at(-1), "unavailable");
  assert.ok(retry, "an unavailable recorder keeps a bounded retry scheduled");
  recorder.dispose();
});

test("a delayed recorder retries immediately when connectivity returns", async () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 220 });
  const command = { type: "roll" as const, playerId: "human-1" };
  const statuses: GameHistorySyncStatus[] = [];
  let requestCount = 0;
  let retry: (() => void) | null = null;

  const recorder = new GameHistoryRecorder(initial, "local", {
    fetcher: async () => {
      requestCount += 1;
      return Response.json(
        { saved: requestCount > 5 },
        { status: requestCount > 5 ? 200 : 503 },
      );
    },
    scheduleRetry: (callback) => {
      retry = callback;
      return 1 as unknown as ReturnType<typeof setTimeout>;
    },
    cancelRetry: () => {
      retry = null;
    },
    onStatusChange: (status) => statuses.push(status),
  });

  recorder.record([
    {
      command,
      beforePhase: initial.phase,
      beforeRound: initial.round,
      state: applyCommand(initial, command),
    },
  ]);

  for (let expectedRequests = 1; expectedRequests < 5; expectedRequests += 1) {
    await waitFor(() => requestCount === expectedRequests && retry !== null);
    const scheduledRetry = retry as () => void;
    retry = null;
    scheduledRetry();
  }
  await waitFor(() => recorder.getStatus() === "unavailable");

  recorder.retryNow();
  await waitFor(() => recorder.getStatus() === "saved");

  assert.equal(requestCount, 6);
  assert.equal(retry, null);
  assert.deepEqual(statuses.slice(-3), ["unavailable", "retrying", "saved"]);
});

test("rapid restart keeps game ids and sequences isolated", async () => {
  const payloads: GameSyncPayload[] = [];
  const fetcher = async (_input: RequestInfo | URL, init?: RequestInit) => {
    payloads.push(JSON.parse(String(init?.body)) as GameSyncPayload);
    return Response.json({ saved: true });
  };

  const first = createGame({ humanCount: 2, botCount: 0, seed: 219 });
  const firstCommand = { type: "roll" as const, playerId: "human-1" };
  const firstRecorder = new GameHistoryRecorder(first, "local", { fetcher });
  firstRecorder.record([
    {
      command: firstCommand,
      beforePhase: first.phase,
      beforeRound: first.round,
      state: applyCommand(first, firstCommand),
    },
  ]);
  await waitFor(() => payloads.length === 1);
  firstRecorder.dispose();

  const second = createGame({ humanCount: 1, botCount: 2, seed: 221 });
  const secondCommand = { type: "roll" as const, playerId: "human-1" };
  const secondRecorder = new GameHistoryRecorder(second, "trainer", { fetcher });
  secondRecorder.record([
    {
      command: secondCommand,
      beforePhase: second.phase,
      beforeRound: second.round,
      state: applyCommand(second, secondCommand),
    },
  ]);
  await waitFor(() => payloads.length === 2);

  assert.notEqual(payloads[0].gameId, payloads[1].gameId);
  assert.deepEqual(payloads.map((payload) => payload.latestSequence), [1, 1]);
  assert.deepEqual(payloads.map((payload) => payload.mode), ["local", "trainer"]);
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

test("trainer moves validate with a deterministic Race seat shadow", () => {
  const initial = createGame({ humanCount: 1, botCount: 1, seed: 224 });
  const latest = applyCommand(initial, { type: "roll", playerId: "human-1" });
  const payload = parseGameSyncPayload({
    gameId,
    writeToken,
    mode: "trainer",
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

  assert.ok(payload?.initialState.seatShadow);
  assert.equal(payload.latestState.seatShadow?.player.kind, "bot");
  assert.equal(payload.latestState.shadowReference, undefined);
});

test("sync validation rejects a forged Race seat-shadow policy", () => {
  const initial = createGame({ humanCount: 1, botCount: 1, seed: 226 });
  const latest = applyCommand(initial, { type: "roll", playerId: "human-1" });
  latest.seatShadow!.player.botStrategy = "heuristic-v2";

  assert.equal(
    parseGameSyncPayload({
      gameId,
      writeToken,
      mode: "trainer",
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
    }),
    null,
  );
});

test("sync validation continues to accept historical v3 parallel shadows", () => {
  const initial = legacyParallelGame(228);
  const latest = applyCommand(initial, { type: "roll", playerId: "human-1" });

  assert.ok(
    parseGameSyncPayload({
      gameId,
      writeToken,
      mode: "trainer",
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
    }),
  );
});

test("sync validation rejects mixed state versions", () => {
  const initial = createGame({ humanCount: 2, botCount: 0, seed: 225 });
  const latest = applyCommand(initial, { type: "roll", playerId: "human-1" });
  latest.version = 1;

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
          actorKind: "human",
          phase: "roll",
          roundNumber: 1,
          clientCreatedAt: "2026-08-01T12:00:01.000Z",
        },
      ],
    }),
    null,
  );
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
