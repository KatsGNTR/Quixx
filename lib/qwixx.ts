export const COLORS = ["red", "yellow", "green", "blue"] as const;

export type Color = (typeof COLORS)[number];
export type Phase = "roll" | "white" | "color" | "gameover";
export type PlayerKind = "human" | "bot";
export type Difficulty = "beginner" | "standard" | "expert";
export type BotStrategy = "heuristic-v1" | "heuristic-v2" | "race-to-lock";
export const DEFAULT_BOT_STRATEGY: BotStrategy = "race-to-lock";
export const PLAYER_ACCENTS = ["plum", "teal", "ochre", "indigo", "clay"] as const;
export type PlayerAccent = (typeof PLAYER_ACCENTS)[number];

export const ROW_VALUES: Record<Color, readonly number[]> = {
  red: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  yellow: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  green: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
  blue: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2],
};

export interface RowState {
  marks: number[];
  lockMarked: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  accent: PlayerAccent;
  kind: PlayerKind;
  difficulty: Difficulty;
  botStrategy?: BotStrategy;
  rows: Record<Color, RowState>;
  penalties: number;
}

export interface DiceState {
  white: [number, number];
  colored: Record<Color, number | null>;
}

export interface MoveOption {
  type: "mark" | "pass";
  color?: Color;
  value?: number;
  label: string;
  utility: number;
}

export interface AssessmentEntry {
  round: number;
  phase: Exclude<Phase, "roll" | "gameover">;
  chosen: string;
  best: string;
  quality: number;
  loss: number;
  referenceStrategy?: BotStrategy;
  signalVersion?:
    | "training-signal-v1"
    | "training-signal-v2"
    | "training-signal-v3"
    | "training-signal-v4";
}

export interface GameEvent {
  id: number;
  text: string;
}

export interface ShadowReference {
  playerId: string;
  strategy: "race-to-lock";
  state: GameState;
}

export interface SeatShadowReference {
  playerId: string;
  strategy: "race-to-lock";
  player: PlayerState;
  activeMarkedThisTurn: boolean;
  finished: boolean;
}

export interface GameState {
  version: 1 | 2 | 3 | 4;
  players: PlayerState[];
  activeIndex: number;
  round: number;
  phase: Phase;
  dice: DiceState;
  lockedRows: Color[];
  pendingWhiteLocks: Color[];
  whitePending: number[];
  activeMarkedThisTurn: boolean;
  rngSeed: number;
  eventSequence: number;
  events: GameEvent[];
  assessments: Record<string, AssessmentEntry[]>;
  winnerIds: string[];
  shadowReference?: ShadowReference;
  seatShadow?: SeatShadowReference;
}

export type GameCommand =
  | { type: "roll"; playerId: string }
  | { type: "mark"; playerId: string; color: Color; value: number }
  | { type: "pass"; playerId: string };

export interface AppliedGameCommand {
  command: GameCommand;
  beforePhase: Phase;
  beforeRound: number;
  state: GameState;
}

export interface BotAdvanceResult {
  state: GameState;
  steps: AppliedGameCommand[];
}

export interface AutomaticTurnNotice {
  id: string;
  playerId: string;
  playerName: string;
  phase: "white" | "color";
  round: number;
  outcome: "skipped" | "failed";
}

export interface AutomationAdvanceResult extends BotAdvanceResult {
  notices: AutomaticTurnNotice[];
}

export interface GameConfig {
  humanCount?: number;
  botCount?: number;
  difficulty?: Difficulty;
  botStrategies?: BotStrategy[];
  humanNames?: string[];
  seed?: number;
  randomizeStart?: boolean;
}

function emptyRows(): Record<Color, RowState> {
  return {
    red: { marks: [], lockMarked: false },
    yellow: { marks: [], lockMarked: false },
    green: { marks: [], lockMarked: false },
    blue: { marks: [], lockMarked: false },
  };
}

function clonePlayer(player: PlayerState): PlayerState {
  return {
    ...player,
    rows: Object.fromEntries(
      COLORS.map((color) => [
        color,
        { ...player.rows[color], marks: [...player.rows[color].marks] },
      ]),
    ) as Record<Color, RowState>,
  };
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    dice: { white: [...state.dice.white], colored: { ...state.dice.colored } },
    lockedRows: [...state.lockedRows],
    pendingWhiteLocks: [...state.pendingWhiteLocks],
    whitePending: [...state.whitePending],
    events: [...state.events],
    winnerIds: [...state.winnerIds],
    assessments: Object.fromEntries(
      Object.entries(state.assessments).map(([id, entries]) => [id, [...entries]]),
    ),
    ...(state.shadowReference
      ? { shadowReference: { ...state.shadowReference } }
      : {}),
    ...(state.seatShadow
      ? {
          seatShadow: {
            ...state.seatShadow,
            player: clonePlayer(state.seatShadow.player),
          },
        }
      : {}),
    players: state.players.map(clonePlayer),
  };
}

function nextRandom(seed: number): [number, number] {
  let value = seed | 0;
  value ^= value << 13;
  value ^= value >>> 17;
  value ^= value << 5;
  const next = value >>> 0 || 0x9e3779b9;
  return [next, next / 4294967296];
}

function rollDie(seed: number): [number, number] {
  const [next, unit] = nextRandom(seed);
  return [next, Math.floor(unit * 6) + 1];
}

function rollDice(seed: number, lockedRows: Color[]): [number, DiceState] {
  let nextSeed = seed;
  const values: number[] = [];
  for (let i = 0; i < 6; i += 1) {
    const result = rollDie(nextSeed);
    nextSeed = result[0];
    values.push(result[1]);
  }
  return [
    nextSeed,
    {
      white: [values[0], values[1]],
      colored: {
        red: lockedRows.includes("red") ? null : values[2],
        yellow: lockedRows.includes("yellow") ? null : values[3],
        green: lockedRows.includes("green") ? null : values[4],
        blue: lockedRows.includes("blue") ? null : values[5],
      },
    },
  ];
}

function concealedDice(lockedRows: Color[]): DiceState {
  return {
    white: [1, 1],
    colored: {
      red: lockedRows.includes("red") ? null : 1,
      yellow: lockedRows.includes("yellow") ? null : 1,
      green: lockedRows.includes("green") ? null : 1,
      blue: lockedRows.includes("blue") ? null : 1,
    },
  };
}

function addEvent(state: GameState, text: string): void {
  state.eventSequence += 1;
  state.events = [{ id: state.eventSequence, text }, ...state.events].slice(0, 8);
}

export function rowCrosses(row: RowState): number {
  return row.marks.length + (row.lockMarked ? 1 : 0);
}

export function rowScore(row: RowState): number {
  const crosses = rowCrosses(row);
  return (crosses * (crosses + 1)) / 2;
}

export function playerScore(player: PlayerState): number {
  return (
    COLORS.reduce((sum, color) => sum + rowScore(player.rows[color]), 0) -
    player.penalties * 5
  );
}

export function indexFor(color: Color, value: number): number {
  return ROW_VALUES[color].indexOf(value);
}

function canMark(
  state: GameState,
  player: PlayerState,
  color: Color,
  value: number,
): boolean {
  if (state.lockedRows.includes(color)) return false;
  const index = indexFor(color, value);
  if (index < 0) return false;
  const row = player.rows[color];
  const last = row.marks.at(-1) ?? -1;
  if (index <= last) return false;
  if (index === 10 && row.marks.length < 5) return false;
  if (state.phase === "white" && state.pendingWhiteLocks.includes(color)) {
    return index === 10 && row.marks.length >= 5;
  }
  return true;
}

function markUtilityV1(player: PlayerState, color: Color, value: number): number {
  const row = player.rows[color];
  const index = indexFor(color, value);
  const previous = row.marks.at(-1) ?? -1;
  const skipped = index - previous - 1;
  const currentCrosses = rowCrosses(row);
  const immediate = currentCrosses + 1;
  const lockBonus = index === 10 ? currentCrosses + 2 + 7 : 0;
  const scarcity = index > 7 ? (index - 7) * 0.45 : 0;
  return immediate + lockBonus - skipped * 0.72 - scarcity;
}

// Expected independent 2d6 rolls until a row has five marks and is lockable.
// The state is (number of marks, last progress position). These values are the
// absorbing-Markov-chain table published with the original Qwixx analysis and
// reproduced by the open-source Quixx.jl implementation.
const MARKOV_ROLLS_TO_LOCKABLE: readonly (readonly number[])[] = [
  [26.2],
  [17.17, 18.7, 20.5, 23.2, 29.4, 46.2],
  [8.8, 9.7, 12.9, 15.8, 23.4, 39.0],
  [4.3, 5.0, 6.7, 9.4, 16.2, 30.0],
  [1.4, 1.8, 2.6, 4.0, 7.2, 18.0],
];

const TWO_DICE_WEIGHTS = [1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1] as const;

export function expectedRollsToLockable(row: RowState): number {
  const marks = row.marks.length;
  if (marks >= 5) return 0;
  if (marks === 0) return MARKOV_ROLLS_TO_LOCKABLE[0][0];
  const lastIndex = row.marks.at(-1);
  if (lastIndex === undefined) return Number.POSITIVE_INFINITY;
  const progress = lastIndex + 2;
  const firstProgressForState = marks + 1;
  return (
    MARKOV_ROLLS_TO_LOCKABLE[marks]?.[progress - firstProgressForState] ??
    Number.POSITIVE_INFINITY
  );
}

function rowAfterMark(row: RowState, index: number): RowState {
  return {
    marks: [...row.marks, index],
    lockMarked: row.lockMarked || index === 10,
  };
}

function immediateScoreGain(row: RowState, index: number): number {
  return rowScore(rowAfterMark(row, index)) - rowScore(row);
}

function skipOpportunityCost(previous: number, index: number): number {
  let cost = 0;
  for (let skipped = previous + 1; skipped < index; skipped += 1) {
    const likelihood = TWO_DICE_WEIGHTS[skipped] / 6;
    cost += 0.38 + likelihood * 0.92;
  }
  return cost;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}

function markovGain(before: number, after: number): number {
  if (Number.isFinite(before) && Number.isFinite(after)) return before - after;
  if (!Number.isFinite(before) && Number.isFinite(after)) return 24;
  if (Number.isFinite(before) && !Number.isFinite(after)) return -36;
  return -12;
}

interface EvaluationContext {
  phase: "white" | "color";
  activeMarked: boolean;
}

function projectedScore(player: PlayerState, color: Color, row: RowState): number {
  return playerScore(player) - rowScore(player.rows[color]) + rowScore(row);
}

function effectiveLockedRows(state: GameState, additional?: Color): Set<Color> {
  return new Set([
    ...state.lockedRows,
    ...state.pendingWhiteLocks,
    ...(additional ? [additional] : []),
  ]);
}

function evaluateHeuristicV2(
  state: GameState,
  player: PlayerState,
  playerIndex: number,
  option: MoveOption,
  context: EvaluationContext,
): number {
  if (option.type === "pass") {
    if (context.phase !== "color" || context.activeMarked) return 0;
    const fourthPenaltyEndsGame = player.penalties >= 3;
    if (!fourthPenaltyEndsGame) return -5;
    const afterPenalty = playerScore(player) - 5;
    const bestOpponent = Math.max(
      ...state.players
        .filter((_, index) => index !== playerIndex)
        .map(playerScore),
      afterPenalty,
    );
    return -5 + clamp((afterPenalty - bestOpponent) / 4, -10, 2);
  }

  const color = option.color!;
  const index = indexFor(color, option.value!);
  const row = player.rows[color];
  const previous = row.marks.at(-1) ?? -1;
  const afterRow = rowAfterMark(row, index);
  const beforeRolls = expectedRollsToLockable(row);
  const afterRolls = expectedRollsToLockable(afterRow);
  const scoreGain = immediateScoreGain(row, index);
  const skipped = skipOpportunityCost(previous, index);
  const afterMarks = afterRow.marks.length;
  const remainingPreLockCells = Math.max(0, 9 - index);
  const cannotBecomeLockable = afterMarks < 5 && remainingPreLockCells < 5 - afterMarks;
  const opponentProgress = Math.max(
    0,
    ...state.players
      .filter((_, candidateIndex) => candidateIndex !== playerIndex)
      .map((candidate) => candidate.rows[color].marks.length),
  );

  let utility =
    scoreGain -
    skipped +
    clamp(markovGain(beforeRolls, afterRolls), -24, 18) * 0.16 +
    Math.min(1.8, row.marks.length * 0.27) +
    Math.min(1.2, opponentProgress * 0.13);

  if (context.phase === "color") utility += 0.22;
  if (afterMarks >= 5 && index < 10) utility += 1.1;
  if (cannotBecomeLockable) utility -= 8;

  if (index === 10) {
    const denial = Math.max(
      0,
      ...state.players
        .filter((_, candidateIndex) => candidateIndex !== playerIndex)
        .map((candidate) => {
          const candidateRow = candidate.rows[color];
          const progressWeight = Math.min(1, candidateRow.marks.length / 5);
          return (28 - rowScore(candidateRow)) * progressWeight;
        }),
    );
    utility += 2.5 + denial * 0.22;

    if (effectiveLockedRows(state, color).size >= 2) {
      const actorAfter = projectedScore(player, color, afterRow);
      const bestOpponent = Math.max(
        ...state.players
          .filter((_, candidateIndex) => candidateIndex !== playerIndex)
          .map(playerScore),
        actorAfter,
      );
      utility += clamp((actorAfter - bestOpponent) / 3.5, -14, 12);
    }
  }

  return utility;
}

function evaluateRaceToLock(
  state: GameState,
  player: PlayerState,
  option: MoveOption,
  context: EvaluationContext,
): number {
  if (option.type === "pass") {
    return context.phase === "color" && !context.activeMarked ? -5 : 0;
  }

  const color = option.color!;
  const index = indexFor(color, option.value!);
  const row = player.rows[color];
  const afterRow = rowAfterMark(row, index);
  if (index === 10) return 100 + immediateScoreGain(row, index);

  const gain = markovGain(
    expectedRollsToLockable(row),
    expectedRollsToLockable(afterRow),
  );
  return gain + immediateScoreGain(row, index) * 0.04 + row.marks.length * 0.03;
}

function enumerateRawOptions(state: GameState, playerId: string): MoveOption[] {
  if (state.phase === "roll" || state.phase === "gameover") return [];
  const playerIndex = state.players.findIndex((player) => player.id === playerId);
  if (playerIndex < 0) return [];
  if (state.phase === "white" && !state.whitePending.includes(playerIndex)) return [];
  if (state.phase === "color" && playerIndex !== state.activeIndex) return [];
  const actor = state.players[playerIndex];
  const options: MoveOption[] = [];

  if (state.phase === "white") {
    const sum = state.dice.white[0] + state.dice.white[1];
    for (const color of COLORS) {
      if (canMark(state, actor, color, sum)) {
        options.push({
          type: "mark",
          color,
          value: sum,
          label: `${color} ${sum}`,
          utility: 0,
        });
      }
    }
  } else {
    for (const color of COLORS) {
      const colored = state.dice.colored[color];
      if (colored === null) continue;
      for (const white of state.dice.white) {
        const value = white + colored;
        if (
          canMark(state, actor, color, value) &&
          !options.some((option) => option.color === color && option.value === value)
        ) {
          options.push({
            type: "mark",
            color,
            value,
            label: `${color} ${value}`,
            utility: 0,
          });
        }
      }
    }
  }

  options.push({ type: "pass", label: "pass", utility: 0 });
  return options;
}

function projectedWhitePlayer(player: PlayerState, option: MoveOption): PlayerState {
  if (option.type === "pass") return player;
  const color = option.color!;
  return {
    ...player,
    rows: {
      ...player.rows,
      [color]: rowAfterMark(player.rows[color], indexFor(color, option.value!)),
    },
  };
}

function colorOptionsAfterWhite(
  state: GameState,
  player: PlayerState,
  whiteOption: MoveOption,
): MoveOption[] {
  const blocked = effectiveLockedRows(
    state,
    whiteOption.type === "mark" && indexFor(whiteOption.color!, whiteOption.value!) === 10
      ? whiteOption.color
      : undefined,
  );
  const options: MoveOption[] = [];
  for (const color of COLORS) {
    if (blocked.has(color)) continue;
    const colored = state.dice.colored[color];
    if (colored === null) continue;
    const row = player.rows[color];
    const last = row.marks.at(-1) ?? -1;
    for (const white of state.dice.white) {
      const value = white + colored;
      const index = indexFor(color, value);
      const legal = index > last && (index !== 10 || row.marks.length >= 5);
      if (
        legal &&
        !options.some((option) => option.color === color && option.value === value)
      ) {
        options.push({
          type: "mark",
          color,
          value,
          label: `${color} ${value}`,
          utility: 0,
        });
      }
    }
  }
  options.push({ type: "pass", label: "pass", utility: 0 });
  return options;
}

function evaluateOption(
  state: GameState,
  player: PlayerState,
  playerIndex: number,
  option: MoveOption,
  strategy: BotStrategy,
  context: EvaluationContext,
): number {
  if (strategy === "heuristic-v1") {
    if (option.type === "pass") {
      return context.phase === "color" && !context.activeMarked ? -5 : 0;
    }
    return markUtilityV1(player, option.color!, option.value!) +
      (context.phase === "color" ? 0.3 : 0);
  }
  if (strategy === "race-to-lock") {
    return evaluateRaceToLock(state, player, option, context);
  }
  return evaluateHeuristicV2(state, player, playerIndex, option, context);
}

export function strategyOptions(
  state: GameState,
  playerId: string,
  strategy: BotStrategy,
): MoveOption[] {
  const playerIndex = state.players.findIndex((player) => player.id === playerId);
  if (playerIndex < 0) return [];
  const player = state.players[playerIndex];
  const options = enumerateRawOptions(state, playerId);
  const context: EvaluationContext = {
    phase: state.phase === "color" ? "color" : "white",
    activeMarked: state.activeMarkedThisTurn,
  };

  for (const option of options) {
    option.utility = evaluateOption(state, player, playerIndex, option, strategy, context);
    if (state.phase !== "white" || playerIndex !== state.activeIndex) continue;

    const projected = projectedWhitePlayer(player, option);
    const lockColor =
      option.type === "mark" && indexFor(option.color!, option.value!) === 10
        ? option.color
        : undefined;
    if (effectiveLockedRows(state, lockColor).size >= 2) continue;

    const activeMarked = state.activeMarkedThisTurn || option.type === "mark";
    const followUps = colorOptionsAfterWhite(state, projected, option);
    const bestFollowUp = Math.max(
      ...followUps.map((followUp) =>
        evaluateOption(
          state,
          projected,
          playerIndex,
          followUp,
          strategy,
          { phase: "color", activeMarked },
        ),
      ),
    );
    option.utility += bestFollowUp;
  }

  return options.sort((a, b) => b.utility - a.utility);
}

export function currentActorIndex(state: GameState): number | null {
  if (state.phase === "roll") return state.activeIndex;
  if (state.phase === "white") return state.whitePending[0] ?? null;
  if (state.phase === "color") return state.activeIndex;
  return null;
}

export function currentActor(state: GameState): PlayerState | null {
  const index = currentActorIndex(state);
  return index === null ? null : state.players[index];
}

export function legalOptions(state: GameState, playerId: string): MoveOption[] {
  return strategyOptions(state, playerId, "heuristic-v2");
}

/**
 * Shows the active player which colored-dice marks could follow their white
 * action. The preview deliberately uses the current score sheet; selecting a
 * white mark can move a row forward, so the exact options are recalculated
 * when the game enters the color phase.
 */
export function previewColorOptions(state: GameState, playerId: string): MoveOption[] {
  if (state.phase !== "white") return [];
  const player = state.players[state.activeIndex];
  if (!player || player.id !== playerId) return [];

  const options: MoveOption[] = [];
  for (const color of COLORS) {
    if (state.lockedRows.includes(color) || state.pendingWhiteLocks.includes(color)) continue;
    const colored = state.dice.colored[color];
    if (colored === null) continue;

    for (const white of state.dice.white) {
      const value = white + colored;
      const index = indexFor(color, value);
      const row = player.rows[color];
      const last = row.marks.at(-1) ?? -1;
      const legal = index >= 0 && index > last && (index !== 10 || row.marks.length >= 5);
      if (legal && !options.some((option) => option.color === color && option.value === value)) {
        options.push({
          type: "mark",
          color,
          value,
          label: `${color} ${value}`,
          utility: evaluateHeuristicV2(
            state,
            player,
            state.activeIndex,
            { type: "mark", color, value, label: `${color} ${value}`, utility: 0 },
            { phase: "color", activeMarked: state.activeMarkedThisTurn },
          ),
        });
      }
    }
  }

  return options.sort((a, b) => b.utility - a.utility);
}

function assessCommand(
  state: GameState,
  player: PlayerState,
  command: GameCommand,
  options: MoveOption[],
): void {
  if (player.kind !== "human" || state.phase === "roll" || state.phase === "gameover" || command.type === "roll") return;
  const best = options[0];
  const chosen =
    options.find(
      (option) =>
        option.type === command.type &&
        (command.type === "pass" ||
          (option.color === command.color && option.value === command.value)),
    ) ?? options.at(-1)!;
  const loss = Math.max(0, best.utility - chosen.utility);
  const quality = Math.max(0, Math.min(1, 1 - loss / 11));
  state.assessments[player.id] = [
    ...(state.assessments[player.id] ?? []),
    {
      round: state.round,
      phase: state.phase,
      chosen: chosen.label,
      best: best.label,
      quality,
      loss,
      ...(state.version !== 1
        ? {
            referenceStrategy: "race-to-lock" as const,
            signalVersion: state.version === 2
              ? "training-signal-v2" as const
              : state.version === 3
                ? "training-signal-v3" as const
                : "training-signal-v4" as const,
          }
        : {}),
    },
  ];
}

function finishGame(state: GameState): void {
  state.phase = "gameover";
  state.whitePending = [];
  const highest = Math.max(...state.players.map(playerScore));
  state.winnerIds = state.players
    .filter((player) => playerScore(player) === highest)
    .map((player) => player.id);
  const winners = state.players
    .filter((player) => state.winnerIds.includes(player.id))
    .map((player) => player.name)
    .join(" & ");
  addEvent(state, `${winners} ${state.winnerIds.length > 1 ? "tie" : "wins"} with ${highest}.`);
}

function shouldEnd(state: GameState): boolean {
  return state.lockedRows.length >= 2 || state.players.some((player) => player.penalties >= 4);
}

function prepareNextTurn(state: GameState): void {
  state.activeIndex = (state.activeIndex + 1) % state.players.length;
  state.round += 1;
  state.phase = "roll";
  state.pendingWhiteLocks = [];
  state.whitePending = [];
  state.activeMarkedThisTurn = false;
  state.dice = concealedDice(state.lockedRows);
  addEvent(state, `${state.players[state.activeIndex].name} is now the active player.`);
}

export function applyCommand(state: GameState, command: GameCommand): GameState {
  const next = cloneState(state);
  if (next.phase === "roll") {
    const player = next.players[next.activeIndex];
    if (command.type !== "roll" || command.playerId !== player.id) return state;
    const [seed, dice] = rollDice(next.rngSeed, next.lockedRows);
    next.rngSeed = seed;
    next.dice = dice;
    next.phase = "white";
    next.pendingWhiteLocks = [];
    next.whitePending = next.players.map((_, index) => index);
    next.activeMarkedThisTurn = false;
    addEvent(next, `${player.name} rolled ${dice.white[0] + dice.white[1]} on white.`);
    advanceParallelShadowReference(next);
    startSeatShadowTurn(next);
    settleSeatShadowReference(next);
    return next;
  }
  if (command.type === "roll") return state;
  const actorIndex = next.phase === "white"
    ? next.players.findIndex((player, index) => player.id === command.playerId && next.whitePending.includes(index))
    : currentActorIndex(next);
  if (actorIndex === null) return state;
  if (actorIndex < 0) return state;
  const player = next.players[actorIndex];
  if (player.id !== command.playerId) return state;
  const options = legalOptions(next, player.id);
  const legal = options.some(
    (option) =>
      option.type === command.type &&
      (command.type === "pass" ||
        (option.color === command.color && option.value === command.value)),
  );
  if (!legal) return state;

  const assessmentOptions =
    player.kind === "human" && next.version !== 1
      ? strategyOptions(next, player.id, "race-to-lock")
      : options;
  assessCommand(next, player, command, assessmentOptions);
  advanceParallelShadowReference(next);
  advanceSeatShadowReference(next, command);
  if (command.type === "mark") {
    const index = indexFor(command.color, command.value);
    const row = player.rows[command.color];
    row.marks.push(index);
    if (index === 10) {
      row.lockMarked = true;
      if (next.phase === "white") {
        if (!next.pendingWhiteLocks.includes(command.color)) {
          next.pendingWhiteLocks.push(command.color);
        }
      } else if (!next.lockedRows.includes(command.color)) {
        next.lockedRows.push(command.color);
        next.dice.colored[command.color] = null;
      }
    }
    if (actorIndex === next.activeIndex) next.activeMarkedThisTurn = true;
    addEvent(next, `${player.name} marked ${command.color} ${command.value}.`);
  } else {
    addEvent(next, `${player.name} passed the ${next.phase} action.`);
  }

  if (next.phase === "white") {
    next.whitePending = next.whitePending.filter((index) => index !== actorIndex);
    if (next.whitePending.length === 0) {
      for (const color of next.pendingWhiteLocks) {
        if (!next.lockedRows.includes(color)) next.lockedRows.push(color);
        next.dice.colored[color] = null;
      }
      if (shouldEnd(next)) {
        finishGame(next);
      } else {
        next.phase = "color";
      }
    }
  } else {
    if (!next.activeMarkedThisTurn) {
      player.penalties += 1;
      addEvent(next, `${player.name} takes a penalty.`);
    }
    if (shouldEnd(next)) finishGame(next);
    else prepareNextTurn(next);
  }
  if (next.phase === "gameover") completeParallelShadowReference(next);
  settleSeatShadowReference(next);
  return next;
}

export function botCommand(state: GameState): GameCommand | null {
  const actor = currentActor(state);
  if (!actor || actor.kind !== "bot") return null;
  if (state.phase === "roll") return { type: "roll", playerId: actor.id };
  const options = strategyOptions(
    state,
    actor.id,
    actor.botStrategy ?? DEFAULT_BOT_STRATEGY,
  );
  const markOptions = options.filter((option) => option.type === "mark");
  const pass = options.find((option) => option.type === "pass")!;
  let choice = options[0];
  if (actor.difficulty === "beginner") {
    const viable = markOptions.filter((option) => option.utility >= pass.utility - 1.25);
    choice = viable[0] ?? pass;
    if ((state.round + state.activeIndex) % 4 === 0 && viable.length > 1) {
      choice = viable[Math.min(1, viable.length - 1)];
    }
  } else if (actor.difficulty === "standard") {
    const viable = markOptions.filter((option) => option.utility >= pass.utility - 0.3);
    choice = options[0];
    if ((state.round + actor.id.length) % 7 === 0 && viable.length > 1) {
      choice = viable[1];
    }
  }
  return choice.type === "pass"
    ? { type: "pass", playerId: actor.id }
    : {
        type: "mark",
        playerId: actor.id,
        color: choice.color!,
        value: choice.value!,
      };
}

function advanceParallelShadowReference(state: GameState): void {
  const reference = state.version === 3 ? state.shadowReference : undefined;
  if (!reference || reference.state.phase === "gameover") return;

  const command = botCommand(reference.state);
  if (!command) return;
  const updated = applyCommand(reference.state, command);
  if (updated !== reference.state) reference.state = updated;
}

function completeParallelShadowReference(state: GameState): void {
  const reference = state.version === 3 ? state.shadowReference : undefined;
  if (!reference || reference.state.phase === "gameover") return;
  reference.state = advanceBots(reference.state);
}

function seatShadowEvaluationState(
  state: GameState,
  reference: SeatShadowReference,
): GameState | null {
  const playerIndex = state.players.findIndex(
    (player) => player.id === reference.playerId,
  );
  if (playerIndex < 0) return null;

  const evaluation = cloneState(state);
  evaluation.version = 2;
  delete evaluation.shadowReference;
  delete evaluation.seatShadow;
  evaluation.players[playerIndex] = clonePlayer(reference.player);
  if (evaluation.activeIndex === playerIndex) {
    evaluation.activeMarkedThisTurn = reference.activeMarkedThisTurn;
  }
  return evaluation;
}

function seatShadowHasEnded(
  state: GameState,
  reference: SeatShadowReference,
): boolean {
  const privateLocks = COLORS.filter(
    (color) => reference.player.rows[color].lockMarked,
  );
  const effectiveLocks = new Set([
    ...state.lockedRows,
    ...state.pendingWhiteLocks,
    ...privateLocks,
  ]);
  return (
    state.phase === "gameover" ||
    effectiveLocks.size >= 2 ||
    reference.player.penalties >= 4
  );
}

function startSeatShadowTurn(state: GameState): void {
  const reference = state.version === 4 ? state.seatShadow : undefined;
  if (!reference || reference.finished) return;
  if (state.players[state.activeIndex]?.id === reference.playerId) {
    reference.activeMarkedThisTurn = false;
  }
}

function advanceSeatShadowReference(
  state: GameState,
  liveCommand: GameCommand,
): void {
  const reference = state.version === 4 ? state.seatShadow : undefined;
  if (
    !reference ||
    reference.finished ||
    liveCommand.type === "roll" ||
    liveCommand.playerId !== reference.playerId
  ) {
    return;
  }

  const evaluation = seatShadowEvaluationState(state, reference);
  if (!evaluation) return;
  const choice = strategyOptions(
    evaluation,
    reference.playerId,
    reference.strategy,
  )[0];
  if (!choice) return;

  const playerIndex = state.players.findIndex(
    (player) => player.id === reference.playerId,
  );
  if (choice.type === "mark") {
    const color = choice.color!;
    const index = indexFor(color, choice.value!);
    const row = reference.player.rows[color];
    row.marks.push(index);
    if (index === 10) row.lockMarked = true;
    if (playerIndex === state.activeIndex) {
      reference.activeMarkedThisTurn = true;
    }
  } else if (
    state.phase === "color" &&
    playerIndex === state.activeIndex &&
    !reference.activeMarkedThisTurn
  ) {
    reference.player.penalties += 1;
  }

  if (state.phase === "color" && playerIndex === state.activeIndex) {
    reference.activeMarkedThisTurn = false;
  }
  if (seatShadowHasEnded(state, reference)) reference.finished = true;
}

function settleSeatShadowReference(state: GameState): void {
  const reference = state.version === 4 ? state.seatShadow : undefined;
  if (!reference || reference.finished) return;
  if (seatShadowHasEnded(state, reference)) reference.finished = true;
}

export function advanceBotsWithTrace(state: GameState): BotAdvanceResult {
  let next = state;
  const steps: AppliedGameCommand[] = [];
  for (let guard = 0; guard < 1_000; guard += 1) {
    if (next.phase === "gameover") break;
    const command = botCommand(next);
    if (!command) break;
    const beforePhase = next.phase;
    const beforeRound = next.round;
    const updated = applyCommand(next, command);
    if (updated === next) break;
    next = updated;
    steps.push({ command, beforePhase, beforeRound, state: next });
  }
  return { state: next, steps };
}

/**
 * Advances bot commands and human actions that have no legal mark. Automatic
 * human passes still travel through applyCommand so persistence and replay see
 * the same canonical command stream as a manual pass.
 */
export function advanceAutomationsWithTrace(state: GameState): AutomationAdvanceResult {
  let next = state;
  const steps: AppliedGameCommand[] = [];
  const notices: AutomaticTurnNotice[] = [];

  for (let guard = 0; guard < 1_000; guard += 1) {
    if (next.phase === "gameover") break;
    const unavailableWhiteIndex = next.phase === "white"
      ? next.whitePending.find((index) => {
          const player = next.players[index];
          return player?.kind === "human" &&
            !legalOptions(next, player.id).some((option) => option.type === "mark");
        })
      : undefined;
    const actor = unavailableWhiteIndex === undefined
      ? currentActor(next)
      : next.players[unavailableWhiteIndex];
    if (!actor) break;

    let command: GameCommand | null = null;
    let automaticHumanPass = false;
    if (actor.kind === "bot") {
      command = botCommand(next);
    } else if (
      (next.phase === "white" || next.phase === "color") &&
      !legalOptions(next, actor.id).some((option) => option.type === "mark")
    ) {
      command = { type: "pass", playerId: actor.id };
      automaticHumanPass = true;
    }

    if (!command) break;
    const beforePhase = next.phase;
    const beforeRound = next.round;
    const penaltiesBefore = actor.penalties;
    const updated = applyCommand(next, command);
    if (updated === next) break;
    steps.push({ command, beforePhase, beforeRound, state: updated });

    if (automaticHumanPass && (beforePhase === "white" || beforePhase === "color")) {
      const updatedPlayer = updated.players.find((player) => player.id === actor.id);
      const failed = (updatedPlayer?.penalties ?? penaltiesBefore) > penaltiesBefore;
      if (failed) {
        const priorSkip = notices.findIndex((notice) =>
          notice.playerId === actor.id &&
          notice.round === beforeRound &&
          notice.phase === "white",
        );
        if (priorSkip >= 0) notices.splice(priorSkip, 1);
      }
      notices.push({
        id: `${updated.eventSequence}-${beforeRound}-${beforePhase}-${actor.id}`,
        playerId: actor.id,
        playerName: actor.name,
        phase: beforePhase,
        round: beforeRound,
        outcome: failed ? "failed" : "skipped",
      });
    }
    next = updated;
  }

  return { state: next, steps, notices };
}

export function advanceBots(state: GameState): GameState {
  return advanceBotsWithTrace(state).state;
}

export function createGame(config: GameConfig = {}): GameState {
  const humanCount = Math.max(0, Math.min(4, config.humanCount ?? 1));
  const botCount = Math.max(0, Math.min(4 - humanCount, config.botCount ?? 2));
  if (humanCount + botCount === 0) {
    throw new Error("A game needs at least one player");
  }
  const difficulty = config.difficulty ?? "standard";
  const players: PlayerState[] = [];
  for (let index = 0; index < humanCount; index += 1) {
    const customName = config.humanNames?.[index]?.trim();
    players.push({
      id: `human-${index + 1}`,
      name: customName || (humanCount === 1 ? "You" : `Player ${index + 1}`),
      accent: PLAYER_ACCENTS[index],
      kind: "human",
      difficulty: "expert",
      rows: emptyRows(),
      penalties: 0,
    });
  }
  for (let index = 0; index < botCount; index += 1) {
    players.push({
      id: `bot-${index + 1}`,
      name: ["Ada", "Mika", "Soren"][index] ?? `Agent ${index + 1}`,
      accent: PLAYER_ACCENTS[(humanCount + index) % PLAYER_ACCENTS.length],
      kind: "bot",
      difficulty,
      botStrategy: config.botStrategies?.[index] ?? DEFAULT_BOT_STRATEGY,
      rows: emptyRows(),
      penalties: 0,
    });
  }
  const initialSeed = (config.seed ?? Date.now()) >>> 0 || 1;
  const [rngSeed, activeIndex] = config.randomizeStart && players.length > 1
    ? (() => {
        const [startSeed] = nextRandom(initialSeed);
        const [next, unit] = nextRandom(startSeed);
        return [next, Math.floor(unit * players.length)] as const;
      })()
    : [initialSeed, 0] as const;
  const assessments = Object.fromEntries(players.map((player) => [player.id, []]));
  const game: GameState = {
    version: 4,
    players,
    activeIndex,
    round: 1,
    phase: "roll",
    dice: concealedDice([]),
    lockedRows: [],
    pendingWhiteLocks: [],
    whitePending: [],
    activeMarkedThisTurn: false,
    rngSeed,
    eventSequence: 1,
    events: [{ id: 1, text: `${players[activeIndex].name} starts as the active player.` }],
    assessments,
    winnerIds: [],
  };

  if (humanCount === 1 && botCount >= 1) {
    const human = players.find((player) => player.kind === "human")!;
    const shadowPlayer = clonePlayer(human);
    shadowPlayer.name = "Race shadow";
    shadowPlayer.kind = "bot";
    shadowPlayer.difficulty = "expert";
    shadowPlayer.botStrategy = "race-to-lock";
    game.seatShadow = {
      playerId: human.id,
      strategy: "race-to-lock",
      player: shadowPlayer,
      activeMarkedThisTurn: false,
      finished: false,
    };
  }

  return game;
}

export function strengthEstimate(state: GameState, playerId: string): {
  version: "training-signal-v3" | "training-signal-v4";
  playerScore: number;
  shadowScore: number | null;
  shadowFinished: boolean;
  scoreRatio: number | null;
  scoreDifference: number | null;
  quality: number;
  confidence: number;
  decisions: number;
  blunders: number;
} {
  const entries = state.assessments[playerId] ?? [];
  const quality = entries.length
    ? entries.reduce((sum, entry) => sum + entry.quality, 0) / entries.length
    : 0.5;
  const player = state.players.find((candidate) => candidate.id === playerId);
  const currentPlayerScore = player ? playerScore(player) : 0;
  const parallelShadowState = state.shadowReference?.playerId === playerId
    ? state.shadowReference.state
    : null;
  const shadowPlayer = state.version === 4 && state.seatShadow?.playerId === playerId
    ? state.seatShadow.player
    : parallelShadowState?.players.find((candidate) => candidate.id === playerId);
  const shadowScore = shadowPlayer ? playerScore(shadowPlayer) : null;
  const scoreRatio =
    shadowScore !== null && shadowScore > 0
      ? currentPlayerScore / shadowScore
      : null;
  return {
    version: state.version === 4 ? "training-signal-v4" : "training-signal-v3",
    playerScore: currentPlayerScore,
    shadowScore,
    shadowFinished: state.version === 4
      ? state.seatShadow?.finished === true
      : parallelShadowState?.phase === "gameover",
    scoreRatio,
    scoreDifference: shadowScore === null
      ? null
      : currentPlayerScore - shadowScore,
    quality,
    confidence: Math.min(1, entries.length / 24),
    decisions: entries.length,
    blunders: entries.filter((entry) => entry.quality < 0.55).length,
  };
}

export function serializeGame(state: GameState): string {
  return JSON.stringify(state);
}

export function deserializeGame(serialized: string): GameState {
  const state = JSON.parse(serialized) as GameState;
  if (
    state.version !== 1 &&
    state.version !== 2 &&
    state.version !== 3 &&
    state.version !== 4
  ) {
    throw new Error("Unsupported game-state version");
  }
  state.players.forEach((player, index) => {
    player.accent ??= PLAYER_ACCENTS[index % PLAYER_ACCENTS.length];
    if (player.kind === "bot") player.botStrategy ??= DEFAULT_BOT_STRATEGY;
  });
  return state;
}
