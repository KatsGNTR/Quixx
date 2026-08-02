import type { HistoryGame } from "./game-history-access.ts";
import { applyCommand, type GameState } from "./qwixx.ts";

export const REPLAY_STATE_VERSIONS: ReadonlySet<number> = new Set([1, 2, 3, 4]);

export interface PreparedReplay {
  game: HistoryGame;
  supported: boolean;
  error: string | null;
  maxSequence: number;
  validSnapshotSequences: number[];
}

export function prepareReplay(game: HistoryGame): PreparedReplay {
  const unsupported =
    !REPLAY_STATE_VERSIONS.has(game.stateVersion) ||
    game.initialState.version !== game.stateVersion ||
    game.latestState.version !== game.stateVersion;
  if (unsupported) {
    return failed(game, "This game uses a newer replay format.");
  }

  let state = game.initialState;
  const authoritative = new Map<number, GameState>([[0, state]]);
  try {
    for (let index = 0; index < game.moves.length; index += 1) {
      const move = game.moves[index];
      if (move.sequence !== index + 1) {
        return failed(game, "The command stream is incomplete.");
      }
      state = applyCommand(state, move.command);
      authoritative.set(move.sequence, state);
    }
  } catch {
    return failed(game, "The command stream cannot be replayed.");
  }

  if (
    game.latestSequence !== game.moves.length ||
    !sameState(state, game.latestState)
  ) {
    return failed(game, "The saved final state does not match the command stream.");
  }

  const validSnapshotSequences = game.snapshots
    .filter((snapshot) => {
      const expected = authoritative.get(snapshot.sequence);
      return expected !== undefined && sameState(expected, snapshot.state);
    })
    .map((snapshot) => snapshot.sequence)
    .sort((left, right) => left - right);

  return {
    game,
    supported: true,
    error: null,
    maxSequence: game.moves.length,
    validSnapshotSequences,
  };
}

export function replayStateAt(
  replay: PreparedReplay,
  requestedSequence: number,
): GameState | null {
  if (!replay.supported) return null;
  const target = Math.min(
    replay.maxSequence,
    Math.max(0, Math.trunc(requestedSequence)),
  );
  const snapshotSequence = replay.validSnapshotSequences
    .filter((sequence) => sequence <= target)
    .at(-1) ?? 0;
  const snapshot = replay.game.snapshots.find(
    (candidate) => candidate.sequence === snapshotSequence,
  );
  let state = snapshot?.state ?? replay.game.initialState;
  for (const move of replay.game.moves) {
    if (move.sequence <= snapshotSequence) continue;
    if (move.sequence > target) break;
    state = applyCommand(state, move.command);
  }
  return state;
}

function failed(game: HistoryGame, error: string): PreparedReplay {
  return {
    game,
    supported: false,
    error,
    maxSequence: Math.max(0, game.latestSequence),
    validSnapshotSequences: [],
  };
}

function sameState(left: GameState, right: GameState): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
