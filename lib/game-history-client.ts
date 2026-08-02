"use client";

import type { GameMode, GameSyncMove, GameSyncPayload } from "./game-history";
import type { AppliedGameCommand, GameState } from "./qwixx";

const SYNC_ENDPOINT = "/api/games/sync";
const MAX_BATCH_SIZE = 64;
const UNAVAILABLE_AFTER_ATTEMPTS = 5;

export type GameHistorySyncStatus =
  | "waiting"
  | "saving"
  | "saved"
  | "retrying"
  | "unavailable";

type HistoryFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

type RetryTimer = ReturnType<typeof setTimeout>;

export interface GameHistoryRecorderOptions {
  onStatusChange?: (status: GameHistorySyncStatus) => void;
  fetcher?: HistoryFetch;
  sendBeacon?: (url: string, data: Blob) => boolean;
  scheduleRetry?: (callback: () => void, delay: number) => RetryTimer;
  cancelRetry?: (timer: RetryTimer) => void;
  now?: () => Date;
}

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
  private readonly onStatusChange?: (status: GameHistorySyncStatus) => void;
  private readonly fetcher: HistoryFetch;
  private readonly sendBeacon: (url: string, data: Blob) => boolean;
  private readonly scheduleRetry: (callback: () => void, delay: number) => RetryTimer;
  private readonly cancelRetry: (timer: RetryTimer) => void;
  private readonly now: () => Date;
  private pending: PendingMove[] = [];
  private nextSequence = 1;
  private inFlight = false;
  private retryAttempt = 0;
  private retryTimer: RetryTimer | null = null;
  private status: GameHistorySyncStatus = "waiting";
  private disposed = false;
  private retireWhenDrained = false;

  constructor(
    initialState: GameState,
    mode: GameMode,
    options: GameHistoryRecorderOptions = {},
  ) {
    this.initialState = initialState;
    this.mode = mode;
    this.onStatusChange = options.onStatusChange;
    this.fetcher = options.fetcher ?? fetch;
    this.sendBeacon =
      options.sendBeacon ??
      ((url, data) => navigator.sendBeacon(url, data));
    this.scheduleRetry = options.scheduleRetry ?? setTimeout;
    this.cancelRetry = options.cancelRetry ?? clearTimeout;
    this.now = options.now ?? (() => new Date());
  }

  record(steps: AppliedGameCommand[]): void {
    if (this.disposed) return;
    let recorded = false;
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
        clientCreatedAt: this.now().toISOString(),
        snapshotState:
          sequence % 16 === 0 || step.state.phase === "gameover"
            ? step.state
            : undefined,
        resultingState: step.state,
      });
      recorded = true;
    }
    if (recorded) this.setStatus("saving");
    void this.flush();
  }

  flushOnPageHide(): void {
    if (this.disposed || this.pending.length === 0) return;
    const batch = this.pending.slice(0, MAX_BATCH_SIZE);
    const payload = this.payloadFor(batch);
    const body = JSON.stringify(payload);
    this.sendBeacon(
      SYNC_ENDPOINT,
      new Blob([body], { type: "application/json" }),
    );
  }

  retryNow(): void {
    if (this.disposed || this.pending.length === 0) return;
    if (this.retryTimer) {
      this.cancelRetry(this.retryTimer);
      this.retryTimer = null;
    }
    this.setStatus("retrying");
    void this.flush();
  }

  retire(): void {
    if (this.disposed) return;
    this.retireWhenDrained = true;
    if (this.retryTimer) {
      this.cancelRetry(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.pending.length === 0 && !this.inFlight) {
      this.dispose();
      return;
    }
    void this.flush();
  }

  dispose(): void {
    this.disposed = true;
    if (this.retryTimer) {
      this.cancelRetry(this.retryTimer);
      this.retryTimer = null;
    }
  }

  getStatus(): GameHistorySyncStatus {
    return this.status;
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
    if (this.disposed || this.inFlight || this.pending.length === 0) return;
    if (this.retryTimer) {
      this.cancelRetry(this.retryTimer);
      this.retryTimer = null;
    }

    this.inFlight = true;
    const batch = this.pending.slice(0, MAX_BATCH_SIZE);
    try {
      const response = await this.fetcher(SYNC_ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(this.payloadFor(batch)),
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error(`Game history sync returned ${response.status}`);

      this.pending.splice(0, batch.length);
      this.retryAttempt = 0;
      this.setStatus(this.pending.length > 0 ? "saving" : "saved");
    } catch {
      this.retryAttempt += 1;
      this.setStatus(
        this.retryAttempt >= UNAVAILABLE_AFTER_ATTEMPTS
          ? "unavailable"
          : "retrying",
      );
      if (!this.disposed) {
        const delay = Math.min(
          30_000,
          1_000 * 2 ** Math.min(5, this.retryAttempt - 1),
        );
        this.retryTimer = this.scheduleRetry(() => {
          this.retryTimer = null;
          void this.flush();
        }, delay);
      }
    } finally {
      this.inFlight = false;
    }

    if (!this.disposed && this.pending.length > 0 && !this.retryTimer) {
      queueMicrotask(() => void this.flush());
    } else if (
      this.retireWhenDrained &&
      !this.disposed &&
      this.pending.length === 0 &&
      !this.inFlight
    ) {
      this.dispose();
    }
  }

  private setStatus(status: GameHistorySyncStatus): void {
    if (this.disposed || this.status === status) return;
    this.status = status;
    this.onStatusChange?.(status);
  }
}
