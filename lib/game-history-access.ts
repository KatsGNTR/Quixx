import type { GameMode } from "./game-history.ts";
import type { GameCommand, GameState } from "./qwixx.ts";

export const HISTORY_PAGE_SIZE = 10;
export const HISTORY_PAGE_SIZE_MAX = 25;
export const HISTORY_TREND_GAME_MAX = 500;

export interface GameSummaryPlayer {
  id: string;
  name: string;
  kind: "human" | "bot";
  botStrategy: string | null;
  score: number;
  crosses: number;
  penalties: number;
  locks: number;
  won: boolean;
  assessedDecisions: number;
}

export interface GameSummary {
  round: number;
  lockedRows: string[];
  winnerIds: string[];
  players: GameSummaryPlayer[];
}

export interface HistoryListItem {
  gameId: string;
  mode: GameMode;
  stateVersion: number;
  humanCount: number;
  botCount: number;
  difficulty: string | null;
  latestSequence: number;
  startedAt: string;
  completedAt: string;
  finalStats: GameSummary;
}

export interface HistoryPage {
  games: HistoryListItem[];
  nextCursor: string | null;
}

export interface HistoryTrendPlayer {
  name: string;
  kind: "human" | "bot";
  score: number;
}

export interface HistoryTrendGame {
  gameId: string;
  mode: GameMode;
  playerCount: number;
  completedAt: string;
  players: HistoryTrendPlayer[];
}

export interface HistoryTrendResponse {
  games: HistoryTrendGame[];
  truncated: boolean;
  maxGames: number;
}

export interface HistoryTrendFilters {
  playerName: string | null;
  mode: GameMode | null;
  playerCount: number | null;
}

export interface HistoryTrendSeriesPoint {
  gameId: string;
  gameNumber: number;
  completedAt: string;
  mode: GameMode;
  playerCount: number;
  score: number;
}

export interface HistoryTrendSeries {
  key: string;
  name: string;
  kind: "human" | "bot";
  points: HistoryTrendSeriesPoint[];
}

export interface HistoryTrendRegression {
  slope: number;
  intercept: number;
  startScore: number;
  endScore: number;
}

export interface HistoryTrendMetrics {
  gameCount: number;
  averageScore: number;
  scoreSlope: number | null;
  actualWinRate: number;
  expectedWinRate: number;
  averageRank: number;
  expectedRank: number;
}

export interface HistoryMove {
  sequence: number;
  command: GameCommand;
  actorKind: "human" | "bot";
  phase: GameState["phase"];
  roundNumber: number;
  clientCreatedAt: string;
}

export interface HistorySnapshot {
  sequence: number;
  state: GameState;
}

export interface HistoryGame extends HistoryListItem {
  initialState: GameState;
  latestState: GameState;
  moves: HistoryMove[];
  snapshots: HistorySnapshot[];
}

export interface HistoryExportV1 {
  format: "qwixx-strength-lab-game";
  exportVersion: 1;
  exportedAt: string;
  game: Omit<HistoryListItem, "gameId"> & {
    gameId: string;
    initialState: GameState;
    commands: Array<{ sequence: number; command: GameCommand }>;
  };
}

export interface HistoryCursor {
  completedAt: string;
  gameId: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isGameId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function normalizeHistoryLimit(value: string | null): number {
  if (!value) return HISTORY_PAGE_SIZE;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return HISTORY_PAGE_SIZE;
  return Math.min(HISTORY_PAGE_SIZE_MAX, Math.max(1, parsed));
}

export function filterHistoryTrendGames(
  games: HistoryTrendGame[],
  filters: HistoryTrendFilters,
): HistoryTrendGame[] {
  const playerName = filters.playerName?.trim().toLocaleLowerCase() ?? null;
  return games.filter((game) =>
    (filters.mode === null || game.mode === filters.mode) &&
    (filters.playerCount === null || game.playerCount === filters.playerCount) &&
    (playerName === null || game.players.some((player) =>
      player.name.toLocaleLowerCase() === playerName,
    )),
  );
}

/**
 * Builds one chronological result series per participant. Game numbers are
 * local to the participant, so every completed game in that player's filtered
 * history becomes the next observation.
 */
export function buildHistoryTrendSeries(
  games: HistoryTrendGame[],
  playerName: string | null = null,
): HistoryTrendSeries[] {
  const selectedName = playerName?.trim().toLocaleLowerCase() || null;
  const byParticipant = new Map<string, HistoryTrendSeries>();
  const chronologicalGames = [...games].sort((left, right) =>
    left.completedAt.localeCompare(right.completedAt) || left.gameId.localeCompare(right.gameId),
  );

  for (const game of chronologicalGames) {
    for (const player of game.players) {
      const normalizedName = player.name.toLocaleLowerCase();
      if (selectedName !== null && normalizedName !== selectedName) continue;
      const key = `${player.kind}:${normalizedName}`;
      const entry = byParticipant.get(key) ?? {
        key,
        name: player.name,
        kind: player.kind,
        points: [],
      };
      entry.points.push({
        gameId: game.gameId,
        gameNumber: entry.points.length + 1,
        completedAt: game.completedAt,
        mode: game.mode,
        playerCount: game.playerCount,
        score: player.score,
      });
      byParticipant.set(key, entry);
    }
  }

  return [...byParticipant.values()].sort((left, right) =>
    Number(left.kind === "bot") - Number(right.kind === "bot") || left.name.localeCompare(right.name),
  );
}

export function fitHistoryTrendRegression(
  points: HistoryTrendSeriesPoint[],
): HistoryTrendRegression | null {
  if (points.length < 2) return null;
  const meanX = points.reduce((total, point) => total + point.gameNumber, 0) / points.length;
  const meanY = points.reduce((total, point) => total + point.score, 0) / points.length;
  const denominator = points.reduce(
    (total, point) => total + (point.gameNumber - meanX) ** 2,
    0,
  );
  if (denominator === 0) return null;
  const slope = points.reduce(
    (total, point) => total + (point.gameNumber - meanX) * (point.score - meanY),
    0,
  ) / denominator;
  const intercept = meanY - slope * meanX;
  return {
    slope,
    intercept,
    startScore: intercept + slope,
    endScore: intercept + slope * points.length,
  };
}

/**
 * Computes player-level descriptive metrics from real filtered game results.
 * Expected values are neutral equal-chance baselines derived only from table
 * size. Tied wins are split and ranks use the average occupied tie positions.
 */
export function calculateHistoryTrendMetrics(
  games: HistoryTrendGame[],
  playerName: string,
): HistoryTrendMetrics | null {
  const normalizedName = playerName.trim().toLocaleLowerCase();
  if (!normalizedName) return null;
  const chronologicalGames = [...games].sort((left, right) =>
    left.completedAt.localeCompare(right.completedAt) || left.gameId.localeCompare(right.gameId),
  );
  const results: Array<{
    score: number;
    winShare: number;
    expectedWinShare: number;
    rank: number;
    expectedRank: number;
  }> = [];

  for (const game of chronologicalGames) {
    const player = game.players.find((candidate) =>
      candidate.name.toLocaleLowerCase() === normalizedName,
    );
    if (!player || game.players.length === 0) continue;
    const scores = game.players.map((candidate) => candidate.score);
    const topScore = Math.max(...scores);
    const tiedWinners = scores.filter((score) => score === topScore).length;
    const higherScores = scores.filter((score) => score > player.score).length;
    const equalScores = scores.filter((score) => score === player.score).length;
    const tableSize = game.playerCount > 0 ? game.playerCount : game.players.length;
    results.push({
      score: player.score,
      winShare: player.score === topScore ? 1 / tiedWinners : 0,
      expectedWinShare: 1 / tableSize,
      rank: 1 + higherScores + (equalScores - 1) / 2,
      expectedRank: (tableSize + 1) / 2,
    });
  }

  if (results.length === 0) return null;
  const series = buildHistoryTrendSeries(chronologicalGames, playerName)[0];
  const regression = series ? fitHistoryTrendRegression(series.points) : null;
  const average = (values: number[]) =>
    values.reduce((total, value) => total + value, 0) / values.length;
  return {
    gameCount: results.length,
    averageScore: average(results.map((result) => result.score)),
    scoreSlope: regression?.slope ?? null,
    actualWinRate: average(results.map((result) => result.winShare)),
    expectedWinRate: average(results.map((result) => result.expectedWinShare)),
    averageRank: average(results.map((result) => result.rank)),
    expectedRank: average(results.map((result) => result.expectedRank)),
  };
}

export function encodeHistoryCursor(cursor: HistoryCursor): string {
  return base64UrlEncode(JSON.stringify(cursor));
}

export function decodeHistoryCursor(value: string | null): HistoryCursor | null {
  if (!value || value.length > 512) return null;
  try {
    const decoded = JSON.parse(base64UrlDecode(value)) as Partial<HistoryCursor>;
    if (
      typeof decoded.completedAt !== "string" ||
      !Number.isFinite(Date.parse(decoded.completedAt)) ||
      typeof decoded.gameId !== "string" ||
      !isGameId(decoded.gameId)
    ) {
      return null;
    }
    return { completedAt: decoded.completedAt, gameId: decoded.gameId };
  } catch {
    return null;
  }
}

export function buildHistoryExport(
  game: HistoryGame,
  exportedAt = new Date().toISOString(),
): HistoryExportV1 {
  return {
    format: "qwixx-strength-lab-game",
    exportVersion: 1,
    exportedAt,
    game: {
      gameId: game.gameId,
      mode: game.mode,
      stateVersion: game.stateVersion,
      humanCount: game.humanCount,
      botCount: game.botCount,
      difficulty: game.difficulty,
      latestSequence: game.latestSequence,
      startedAt: game.startedAt,
      completedAt: game.completedAt,
      finalStats: game.finalStats,
      initialState: game.initialState,
      commands: game.moves.map(({ sequence, command }) => ({ sequence, command })),
    },
  };
}

function base64UrlEncode(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function base64UrlDecode(value: string): string {
  const standard = value.replaceAll("-", "+").replaceAll("_", "/");
  const padding = "=".repeat((4 - (standard.length % 4)) % 4);
  const binary = atob(standard + padding);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}
