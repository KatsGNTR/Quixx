import {
  COLORS,
  playerScore,
  rowCrosses,
  type GameCommand,
  type GameState,
  type Phase,
  type PlayerKind,
} from "./qwixx.ts";

export type GameMode = "trainer" | "local";

export interface GameSyncMove {
  sequence: number;
  command: GameCommand;
  actorKind: PlayerKind;
  phase: Phase;
  roundNumber: number;
  clientCreatedAt: string;
  snapshotState?: GameState;
}

export interface GameSyncPayload {
  gameId: string;
  writeToken: string;
  mode: GameMode;
  startedAt: string;
  initialState: GameState;
  latestState: GameState;
  latestSequence: number;
  moves: GameSyncMove[];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,128}$/;
const PHASES = new Set<Phase>(["roll", "white", "color", "gameover"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, maximum: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maximum;
}

function isIntegerBetween(value: unknown, minimum: number, maximum: number): value is number {
  return Number.isInteger(value) && Number(value) >= minimum && Number(value) <= maximum;
}

function isIsoTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 40 &&
    Number.isFinite(Date.parse(value))
  );
}

function isGameCommand(value: unknown): value is GameCommand {
  if (!isRecord(value) || !isBoundedString(value.playerId, 64)) return false;
  if (value.type === "roll" || value.type === "pass") return true;
  return (
    value.type === "mark" &&
    COLORS.includes(value.color as (typeof COLORS)[number]) &&
    isIntegerBetween(value.value, 2, 12)
  );
}

function hasValidPlayerRows(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return COLORS.every((color) => {
    const row = value[color];
    return (
      isRecord(row) &&
      Array.isArray(row.marks) &&
      row.marks.length <= 11 &&
      row.marks.every((mark) => isIntegerBetween(mark, 0, 10)) &&
      row.marks.every((mark, index, marks) => index === 0 || mark > marks[index - 1]) &&
      typeof row.lockMarked === "boolean"
    );
  });
}

export function isGameState(value: unknown): value is GameState {
  if (
    !isRecord(value) ||
    (value.version !== 1 &&
      value.version !== 2 &&
      value.version !== 3 &&
      value.version !== 4) ||
    !Array.isArray(value.players)
  ) {
    return false;
  }
  const players = value.players;
  if (players.length < 1 || players.length > 4) return false;

  const playerIds = new Set<string>();
  for (const candidate of players) {
    if (
      !isRecord(candidate) ||
      !isBoundedString(candidate.id, 64) ||
      !isBoundedString(candidate.name, 24) ||
      (candidate.kind !== "human" && candidate.kind !== "bot") ||
      !isIntegerBetween(candidate.penalties, 0, 4) ||
      !hasValidPlayerRows(candidate.rows)
    ) {
      return false;
    }
    playerIds.add(candidate.id);
  }
  if (playerIds.size !== players.length) return false;

  const assessments = value.assessments;
  const dice = value.dice;
  if (!isRecord(assessments) || !isRecord(dice)) return false;
  const coloredDice = dice.colored;
  if (!isRecord(coloredDice)) return false;

  if (
    !isIntegerBetween(value.activeIndex, 0, players.length - 1) ||
    !isIntegerBetween(value.round, 1, 10_000) ||
    !PHASES.has(value.phase as Phase) ||
    !isIntegerBetween(value.rngSeed, 0, 4_294_967_295) ||
    !isIntegerBetween(value.eventSequence, 0, 1_000_000) ||
    !Array.isArray(value.lockedRows) ||
    !value.lockedRows.every((color) => COLORS.includes(color)) ||
    !Array.isArray(value.pendingWhiteLocks) ||
    !value.pendingWhiteLocks.every((color) => COLORS.includes(color)) ||
    !Array.isArray(value.whitePending) ||
    !value.whitePending.every((index) => isIntegerBetween(index, 0, players.length - 1)) ||
    !Array.isArray(value.winnerIds) ||
    !value.winnerIds.every((id) => typeof id === "string" && playerIds.has(id)) ||
    typeof value.activeMarkedThisTurn !== "boolean" ||
    !Array.isArray(value.events) ||
    value.events.length > 8 ||
    !value.events.every(
      (event) =>
        isRecord(event) &&
        isIntegerBetween(event.id, 0, 1_000_000) &&
        isBoundedString(event.text, 180),
    ) ||
    !players.every((player) =>
      isRecord(player) &&
      typeof player.id === "string" &&
      Array.isArray(assessments[player.id]),
    ) ||
    !Array.isArray(dice.white) ||
    dice.white.length !== 2 ||
    !dice.white.every((die) => isIntegerBetween(die, 1, 6))
  ) {
    return false;
  }

  const hasValidDice = COLORS.every((color) => {
    const die = coloredDice[color];
    return die === null || isIntegerBetween(die, 1, 6);
  });
  if (!hasValidDice) return false;

  const parallelReference = value.shadowReference;
  const seatReference = value.seatShadow;
  if (parallelReference !== undefined) {
    if (
      value.version !== 3 ||
      seatReference !== undefined ||
      !isRecord(parallelReference) ||
      parallelReference.strategy !== "race-to-lock" ||
      !isBoundedString(parallelReference.playerId, 64) ||
      !isRecord(parallelReference.state) ||
      parallelReference.state.version !== 2 ||
      !isGameState(parallelReference.state)
    ) {
      return false;
    }

    const shadowState = parallelReference.state;
    const outerPlayer = players.find(
      (candidate) =>
        isRecord(candidate) && candidate.id === parallelReference.playerId,
    );
    const shadowPlayer = shadowState.players.find(
      (candidate) => candidate.id === parallelReference.playerId,
    );
    return (
      isRecord(outerPlayer) &&
      outerPlayer.kind === "human" &&
      shadowPlayer?.kind === "bot" &&
      shadowPlayer.difficulty === "expert" &&
      shadowPlayer.botStrategy === "race-to-lock" &&
      players.length === shadowState.players.length &&
      players.every(
        (candidate, index) =>
          isRecord(candidate) &&
          candidate.id === shadowState.players[index]?.id,
      )
    );
  }

  if (seatReference === undefined) return true;
  if (
    value.version !== 4 ||
    !isRecord(seatReference) ||
    seatReference.strategy !== "race-to-lock" ||
    !isBoundedString(seatReference.playerId, 64) ||
    typeof seatReference.activeMarkedThisTurn !== "boolean" ||
    typeof seatReference.finished !== "boolean" ||
    !isRecord(seatReference.player) ||
    seatReference.player.id !== seatReference.playerId ||
    seatReference.player.name !== "Race shadow" ||
    seatReference.player.kind !== "bot" ||
    seatReference.player.difficulty !== "expert" ||
    seatReference.player.botStrategy !== "race-to-lock" ||
    !isIntegerBetween(seatReference.player.penalties, 0, 4) ||
    !hasValidPlayerRows(seatReference.player.rows)
  ) {
    return false;
  }
  const outerPlayer = players.find(
    (candidate) =>
      isRecord(candidate) && candidate.id === seatReference.playerId,
  );
  return isRecord(outerPlayer) && outerPlayer.kind === "human";
}

function samePlayers(left: GameState, right: GameState): boolean {
  return (
    left.players.length === right.players.length &&
    left.players.every((player, index) => player.id === right.players[index]?.id)
  );
}

function sameStateVersion(left: GameState, right: GameState): boolean {
  return left.version === right.version;
}

function sameShadowContract(left: GameState, right: GameState): boolean {
  if (!left.shadowReference || !right.shadowReference) {
    if (left.shadowReference !== undefined || right.shadowReference !== undefined) {
      return false;
    }
  } else if (
    left.shadowReference.playerId !== right.shadowReference.playerId ||
    left.shadowReference.strategy !== right.shadowReference.strategy
  ) {
    return false;
  }
  if (!left.seatShadow || !right.seatShadow) {
    return left.seatShadow === undefined && right.seatShadow === undefined;
  }
  return (
    left.seatShadow.playerId === right.seatShadow.playerId &&
    left.seatShadow.strategy === right.seatShadow.strategy
  );
}

export function parseGameSyncPayload(value: unknown): GameSyncPayload | null {
  if (
    !isRecord(value) ||
    typeof value.gameId !== "string" ||
    !UUID_PATTERN.test(value.gameId) ||
    typeof value.writeToken !== "string" ||
    !TOKEN_PATTERN.test(value.writeToken) ||
    (value.mode !== "trainer" && value.mode !== "local") ||
    !isIsoTimestamp(value.startedAt) ||
    !isGameState(value.initialState) ||
    !isGameState(value.latestState) ||
    !sameStateVersion(value.initialState, value.latestState) ||
    !sameShadowContract(value.initialState, value.latestState) ||
    !samePlayers(value.initialState, value.latestState) ||
    !isIntegerBetween(value.latestSequence, 0, 1_000_000) ||
    !Array.isArray(value.moves) ||
    value.moves.length === 0 ||
    value.moves.length > 64
  ) {
    return null;
  }

  const humans = value.initialState.players.filter((player) => player.kind === "human").length;
  const bots = value.initialState.players.length - humans;
  if (
    (value.mode === "trainer" && (humans !== 1 || bots < 1)) ||
    (value.mode === "local" && (humans < 2 || bots !== 0)) ||
    (value.mode === "trainer" &&
      value.initialState.version === 3 &&
      !value.initialState.shadowReference) ||
    (value.mode === "trainer" &&
      value.initialState.version === 4 &&
      !value.initialState.seatShadow) ||
    (value.mode === "local" &&
      (value.initialState.shadowReference !== undefined ||
        value.latestState.shadowReference !== undefined ||
        value.initialState.seatShadow !== undefined ||
        value.latestState.seatShadow !== undefined))
  ) {
    return null;
  }

  let previousSequence = 0;
  for (const candidate of value.moves) {
    if (!isRecord(candidate)) return null;
    const command = candidate.command;
    if (
      !isIntegerBetween(candidate.sequence, 1, 1_000_000) ||
      candidate.sequence <= previousSequence ||
      !isGameCommand(command) ||
      !value.initialState.players.some((player) => player.id === command.playerId) ||
      (candidate.actorKind !== "human" && candidate.actorKind !== "bot") ||
      !PHASES.has(candidate.phase as Phase) ||
      !isIntegerBetween(candidate.roundNumber, 1, 10_000) ||
      !isIsoTimestamp(candidate.clientCreatedAt) ||
      (candidate.snapshotState !== undefined &&
        (!isGameState(candidate.snapshotState) ||
          !sameStateVersion(value.initialState, candidate.snapshotState) ||
          !sameShadowContract(value.initialState, candidate.snapshotState) ||
          !samePlayers(value.initialState, candidate.snapshotState)))
    ) {
      return null;
    }
    const actor = value.initialState.players.find(
      (player) => player.id === command.playerId,
    );
    if (actor?.kind !== candidate.actorKind) return null;
    previousSequence = candidate.sequence;
  }

  if (
    previousSequence !== value.latestSequence
  ) {
    return null;
  }

  return value as unknown as GameSyncPayload;
}

export function buildGameSummary(state: GameState) {
  return {
    round: state.round,
    lockedRows: state.lockedRows,
    winnerIds: state.winnerIds,
    players: state.players.map((player) => ({
      id: player.id,
      name: player.name,
      kind: player.kind,
      botStrategy: player.botStrategy ?? null,
      score: playerScore(player),
      crosses: COLORS.reduce(
        (total, color) => total + rowCrosses(player.rows[color]),
        0,
      ),
      penalties: player.penalties,
      locks: COLORS.filter((color) => player.rows[color].lockMarked).length,
      won: state.winnerIds.includes(player.id),
      assessedDecisions: state.assessments[player.id]?.length ?? 0,
    })),
  };
}
