"use client";

import type { GameMode, GameSyncMove, GameSyncPayload } from "./game-history";
import type { AppliedGameCommand, GameState } from "./qwixx";

const SYNC_ENDPOINT = "/api/games/sync";
const MAX_BATCH_SIZE = 64;

type PendingMove = GameSyncMove & {
  resultingState: GameState;
};

function randomBytes(length: number): Uint8Array {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

function randomUuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = randomBytes(16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4).join(""),
    hex.slice(4, 6).join(""),
    hex.slice(6, 8).join(""),
    hex.slice(8, 10).join(""),
    hex.slice(10).join(""),
  ].join("-");
}

function randomWriteToken(): string {
  const binary = String.fromCharCode(...randomBytes(32));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function publicMove(move: PendingMove): GameSyncMove {
  return {
    sequence: move.sequence,
    command: move.command,
    actorKind: move.actorKind,
    phase: move.phase,
    roundNumber: move.roundNumber,
    clientCreatedAt: move.clientCreatedAt,
    snapshotState: move.snapshotState,
  };
}

export class GameHistoryRecorder {
  private readonly gameId = randomUuid();
  private readonly writeToken = randomWriteToken();
  private readonly startedAt = new Date().toISOString();
  private readonly initialState: GameState;
  private readonly mode: GameMode;
  private pending: PendingMove[] = [];
  private nextSequence = 1;
  private initialSynced = false;
  private inFlight = false;
  private retryAttempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(initialState: GameState, mode: GameMode) {
    this.initialState = initialState;
    this.mode = mode;
    queueMicrotask(() => void this.flush());
  }

  record(steps: AppliedGameCommand[]): void {
    for (const step of steps) {
      const actor = step.state.players.find(
        (player) => player.id === step.command.playerId,
      );
      if (!actor) continue;
      const sequence = this.nextSequence;
      this.nextSequence += 1;
      this.pending.push({
        sequence,
        command: step.command,
        actorKind: actor.kind,
        phase: step.beforePhase,
        roundNumber: step.beforeRound,
        clientCreatedAt: new Date().toISOString(),
        snapshotState:
          sequence % 16 === 0 || step.state.phase === "gameover"
            ? step.state
            : undefined,
        resultingState: step.state,
      });
    }
    void this.flush();
  }

  flushOnPageHide(): void {
    if (this.initialSynced && this.pending.length === 0) return;
    const batch = this.pending.slice(0, MAX_BATCH_SIZE);
    const payload = this.payloadFor(batch);
    const body = JSON.stringify(payload);
    navigator.sendBeacon(
      SYNC_ENDPOINT,
      new Blob([body], { type: "application/json" }),
    );
  }

  private payloadFor(batch: PendingMove[]): GameSyncPayload {
    const latest = batch.at(-1);
    return {
      gameId: this.gameId,
      writeToken: this.writeToken,
      mode: this.mode,
      startedAt: this.startedAt,
      initialState: this.initialState,
      latestState: latest?.resultingState ?? this.initialState,
      latestSequence: latest?.sequence ?? 0,
      moves: batch.map(publicMove),
    };
  }

  private async flush(): Promise<void> {
    if (this.inFlight || (this.initialSynced && this.pending.length === 0)) return;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }

    this.inFlight = true;
    const batch = this.pending.slice(0, MAX_BATCH_SIZE);
    try {
      const response = await fetch(SYNC_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(this.payloadFor(batch)),
        credentials: "same-origin",
        keepalive: true,
      });
      if (!response.ok) throw new Error(`Game history sync returned ${response.status}`);

      this.initialSynced = true;
      this.pending.splice(0, batch.length);
      this.retryAttempt = 0;
    } catch {
      this.retryAttempt += 1;
      const delay = Math.min(30_000, 1_000 * 2 ** Math.min(5, this.retryAttempt - 1));
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        void this.flush();
      }, delay);
    } finally {
      this.inFlight = false;
    }

    if (this.initialSynced && this.pending.length > 0 && !this.retryTimer) {
      queueMicrotask(() => void this.flush());
    }
  }
}
