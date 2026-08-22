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
