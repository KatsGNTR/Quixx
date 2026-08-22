"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import {
  advanceAutomationsWithTrace,
  applyCommand,
  type AutomaticTurnNotice,
  COLORS,
  Color,
  createGame,
  currentActor,
  Difficulty,
  GameCommand,
  GameState,
  legalOptions,
  playerScore,
  previewColorOptions,
  rowCrosses,
  ROW_VALUES,
  strengthEstimate,
} from "@/lib/qwixx";
import {
  GameHistoryRecorder,
  type GameHistorySyncStatus,
} from "@/lib/game-history-client";
import {
  automaticTurnFeedbackCopy,
  selectGameFeedbackLayer,
  TURN_RESOLUTION_FEEDBACK_MS,
} from "@/app/game-feedback";

const COLOR_LABELS: Record<Color, string> = {
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
};

const PLAYER_ACCENT_HEX: Record<GameState["players"][number]["accent"], string> = {
  plum: "#7d678c",
  teal: "#4f817c",
  ochre: "#a47d3f",
  indigo: "#61749b",
  clay: "#a1675f",
};
const HUMAN_SETUP_ACCENTS = ["plum", "teal", "ochre", "indigo"] as const;

type AccentStyle = CSSProperties & { "--player-accent": string };
type TurnResolutionStyle = CSSProperties & { "--turn-resolution-duration": string };
type DiceEmphasis = "current" | "next" | "muted" | "normal";
type TableSeat = "bottom" | "top";
type TableDirection = "top" | "top-left" | "top-right" | "bottom" | "bottom-left" | "bottom-right";

const HISTORY_STATUS_COPY: Record<
  GameHistorySyncStatus,
  { label: string; compactLabel: string }
> = {
  waiting: {
    label: "History starts after the first move",
    compactLabel: "Not saved yet",
  },
  saving: { label: "Saving game", compactLabel: "Saving" },
  saved: { label: "Game saved", compactLabel: "Saved" },
  retrying: { label: "Retrying save", compactLabel: "Retrying" },
  unavailable: {
    label: "Save delayed — still retrying",
    compactLabel: "Save delayed",
  },
};

function HistorySyncIndicator({
  status,
  compact = false,
}: {
  status: GameHistorySyncStatus;
  compact?: boolean;
}) {
  const copy = HISTORY_STATUS_COPY[status];
  return (
    <span
      className={`history-sync-status status-${status} ${compact ? "compact" : ""}`}
      role="status"
      aria-live="polite"
      aria-label={copy.label}
      title={copy.label}
    >
      <i aria-hidden="true" />
      <span>{compact ? copy.compactLabel : copy.label}</span>
    </span>
  );
}

const TABLE_SEATS: Record<2 | 3 | 4, TableSeat[]> = {
  2: ["top", "bottom"],
  3: ["top", "top", "bottom"],
  4: ["top", "top", "bottom", "bottom"],
};

const TABLE_DIRECTIONS: Record<2 | 3 | 4, TableDirection[]> = {
  2: ["top", "bottom"],
  3: ["top-left", "top-right", "bottom"],
  4: ["top-left", "top-right", "bottom-left", "bottom-right"],
};

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Dice({
  value,
  color = "white",
  emphasis = "normal",
  caption,
  concealed = false,
}: {
  value: number;
  color?: Color | "white";
  emphasis?: DiceEmphasis;
  caption?: string;
  concealed?: boolean;
}) {
  return (
    <div className={`die-slot dice-${emphasis} ${concealed ? "dice-concealed" : ""}`}>
      <div className={`die die-${color}`} aria-label={concealed ? `${color} die, waiting to roll` : `${color} die: ${value}${caption ? `, ${caption}` : ""}`}>
        {Array.from({ length: 9 }, (_, index) => (
          <span key={index} className={!concealed && PIPS[value].includes(index) ? "pip visible" : "pip"} />
        ))}
      </div>
      {caption && <span className="die-caption">{caption}</span>}
    </div>
  );
}

function MiniRows({ player, lockedRows }: { player: GameState["players"][number]; lockedRows: Color[] }) {
  return (
    <div className="mini-rows" aria-label={`${player.name} row progress`}>
      {COLORS.map((color) => (
        <div className="mini-row" key={color}>
          <span className={`mini-dot ${color}`} />
          {Array.from({ length: 11 }, (_, index) => (
            <span
              key={index}
              className={player.rows[color].marks.includes(index) ? `mini-mark ${color}` : "mini-mark"}
            />
          ))}
          <span className={lockedRows.includes(color) ? "mini-lock locked" : "mini-lock"}>{lockedRows.includes(color) ? "×" : "⌁"}</span>
        </div>
      ))}
    </div>
  );
}

function NewGameDialog({
  open,
  required = false,
  onClose,
  onStart,
}: {
  open: boolean;
  required?: boolean;
  onClose: () => void;
  onStart: (humans: number, bots: number, difficulty: Difficulty, names: string[], startInTableMode: boolean) => void;
}) {
  const [mode, setMode] = useState<"training" | "local">("training");
  const [humans, setHumans] = useState(2);
  const [bots, setBots] = useState(2);
  const [difficulty, setDifficulty] = useState<Difficulty>("standard");
  const [names, setNames] = useState(["", "", "", ""]);
  const visibleHumans = mode === "training" ? 1 : humans;

  function updateName(index: number, name: string) {
    setNames((current) => current.map((value, position) => position === index ? name : value));
  }
  if (!open) return null;
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={() => !required && onClose()}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="new-game-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <p className="eyebrow">Match setup</p>
            <h2 id="new-game-title">Start a new game</h2>
          </div>
          {!required && <button className="icon-button" onClick={onClose} aria-label="Close dialog">×</button>}
        </div>
        <div className="segmented" aria-label="Game mode">
          <button className={mode === "training" ? "active" : ""} onClick={() => setMode("training")}>
            Training
            <small>1 human · {bots} {bots === 1 ? "agent" : "agents"}</small>
          </button>
          <button className={mode === "local" ? "active" : ""} onClick={() => setMode("local")}>
            iPad table
            <small>2–4 score sheets · full screen</small>
          </button>
        </div>
        {mode === "training" ? (
          <div className="setup-fields">
            <label className="field">
              Opponents
              <select value={bots} onChange={(event) => setBots(Number(event.target.value))}>
                <option value={1}>1 bot</option>
                <option value={2}>2 bots</option>
                <option value={3}>3 bots</option>
              </select>
            </label>
            <label className="field">
              Agent strength
              <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>
                <option value="beginner">Beginner</option>
                <option value="standard">Standard</option>
                <option value="expert">Expert</option>
              </select>
            </label>
          </div>
        ) : (
          <label className="field">
            Human players
            <select value={humans} onChange={(event) => setHumans(Number(event.target.value))}>
              <option value={2}>2 players</option>
              <option value={3}>3 players</option>
              <option value={4}>4 players</option>
            </select>
          </label>
        )}
        <div className="name-fields">
          <p>Player names <span>optional</span></p>
          {Array.from({ length: visibleHumans }, (_, index) => (
            <label className="name-field" key={index}>
              <span
                className="player-color-swatch"
                style={{ "--player-accent": PLAYER_ACCENT_HEX[HUMAN_SETUP_ACCENTS[index]] } as AccentStyle}
                aria-hidden="true"
              />
              <input
                value={names[index]}
                onChange={(event) => updateName(index, event.target.value)}
                placeholder={mode === "training" ? "Your name" : `Player ${index + 1}`}
                maxLength={24}
                aria-label={`Name for player ${index + 1}`}
              />
            </label>
          ))}
        </div>
        <div className="architecture-note">
          <span>Online-ready</span>
          Every move is a serializable player command, ready for authoritative rooms in stage two.
        </div>
        <button
          className="primary-button"
          onClick={() => onStart(mode === "training" ? 1 : humans, mode === "training" ? bots : 0, difficulty, names.slice(0, visibleHumans), mode === "local")}
        >
          Start game
        </button>
      </section>
    </div>
  );
}

function RulesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="dialog rules-dialog" role="dialog" aria-modal="true" aria-labelledby="rules-title" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-head">
          <div><p className="eyebrow">Quick rules</p><h2 id="rules-title">How this turn works</h2></div>
          <button className="icon-button" onClick={onClose} aria-label="Close rules">×</button>
        </div>
        <ol className="rules-list">
          <li><b>White action:</b> everyone may mark the white-dice sum in one row.</li>
          <li><b>Color action:</b> the active player may add one white die to one colored die and mark that colored row.</li>
          <li>Marks always move left to right. Skipped cells are gone for good.</li>
          <li>The last number needs five prior marks. Marking it also locks the row.</li>
          <li>Four Fehlwürfe or two locked rows ends the game. Each Fehlwurf costs five points.</li>
        </ol>
      </section>
    </div>
  );
}

function playerCrossTotal(player: GameState["players"][number]): number {
  return COLORS.reduce((total, color) => total + rowCrosses(player.rows[color]), 0);
}

function EndgameSummary({
  game,
  facing = "bottom",
  onDismiss,
  onNewGame,
}: {
  game: GameState;
  facing?: TableSeat;
  onDismiss: () => void;
  onNewGame: () => void;
}) {
  const standings = game.players
    .map((player) => ({
      player,
      score: playerScore(player),
      crosses: playerCrossTotal(player),
      locks: COLORS.filter((color) => player.rows[color].lockMarked).length,
    }))
    .sort((left, right) => right.score - left.score || right.crosses - left.crosses);
  const winnerNames = standings
    .filter(({ player }) => game.winnerIds.includes(player.id))
    .map(({ player }) => player.name)
    .join(" & ");
  const totalCrosses = standings.reduce((total, entry) => total + entry.crosses, 0);
  const totalPenalties = standings.reduce((total, entry) => total + entry.player.penalties, 0);

  return (
    <section className={`endgame-summary facing-${facing}`} aria-label={`Final results facing ${facing} players`}>
      <header className="endgame-summary-head">
        <div><span>Final table</span><h2>{winnerNames || "Game complete"}</h2></div>
        <strong>{standings[0]?.score ?? 0}<small>winning score</small></strong>
      </header>
      <div className="endgame-stats" aria-label="Game statistics">
        <div><strong>{game.round}</strong><span>Rounds</span></div>
        <div><strong>{game.lockedRows.length}</strong><span>Locked rows</span></div>
        <div><strong>{totalCrosses}</strong><span>Crosses</span></div>
        <div><strong>{totalPenalties}</strong><span>Fehlwürfe</span></div>
      </div>
      <ol className="endgame-standings">
        {standings.map(({ player, score, crosses, locks }, index) => (
          <li className={game.winnerIds.includes(player.id) ? "winner" : ""} key={player.id}>
            <b>{index + 1}</b>
            <span className="endgame-player-dot" style={{ "--player-accent": PLAYER_ACCENT_HEX[player.accent] } as AccentStyle} />
            <strong>{player.name}</strong>
            <span><b>{score}</b><small>Score</small></span>
            <span><b>{crosses}</b><small>Crosses</small></span>
            <span><b>{player.penalties}</b><small>Fehlwürfe</small></span>
            <span><b>{locks}</b><small>Locks</small></span>
          </li>
        ))}
      </ol>
      <div className="endgame-actions">
        <button onClick={onDismiss}>Scorecards</button>
        <button className="primary" onClick={onNewGame}>New game</button>
      </div>
    </section>
  );
}

function EndgameOverlay({
  game,
  tableMode,
  onNewGame,
}: {
  game: GameState;
  tableMode: boolean;
  onNewGame: () => void;
}) {
  const gameoverKey = game.phase === "gameover"
    ? `${game.eventSequence}-${game.round}-${game.winnerIds.join("-")}`
    : null;
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!gameoverKey) return;
    const timer = window.setTimeout(() => setRevealedKey(gameoverKey), 1850);
    return () => window.clearTimeout(timer);
  }, [gameoverKey]);

  if (!gameoverKey || dismissedKey === gameoverKey) return null;
  const showResults = revealedKey === gameoverKey;
  const winners = game.players.filter((player) => game.winnerIds.includes(player.id));
  const winnerNames = winners.map((player) => player.name).join(" & ") || "Game complete";
  const accent = winners[0] ? PLAYER_ACCENT_HEX[winners[0].accent] : PLAYER_ACCENT_HEX.teal;
  const dismiss = () => setDismissedKey(gameoverKey);
  const startAgain = () => {
    setDismissedKey(gameoverKey);
    onNewGame();
  };

  return (
    <div
      className={`endgame-layer ${showResults ? "show-results" : "show-winner"} ${tableMode ? "table-endgame" : "standard-endgame"}`}
      style={{ "--player-accent": accent } as AccentStyle}
      role="dialog"
      aria-modal="true"
      aria-live="assertive"
      aria-label={showResults ? "Final results" : `${winnerNames} won`}
    >
      {!showResults ? (
        <div className={`winner-ceremony ${tableMode ? "dual" : "single"}`}>
          <div className="winner-sparks" aria-hidden="true">{Array.from({ length: 12 }, (_, index) => <i key={index} />)}</div>
          {tableMode && (
            <div className="winner-announcement facing-top">
              <span>{winners.length > 1 ? "Winners" : "Winner"}</span>
              <strong>{winnerNames}</strong>
            </div>
          )}
          <div className="winner-announcement facing-bottom">
            <span>{winners.length > 1 ? "Winners" : "Winner"}</span>
            <strong>{winnerNames}</strong>
          </div>
        </div>
      ) : tableMode ? (
        <div className="endgame-results-dual">
          <EndgameSummary game={game} facing="top" onDismiss={dismiss} onNewGame={startAgain} />
          <EndgameSummary game={game} facing="bottom" onDismiss={dismiss} onNewGame={startAgain} />
        </div>
      ) : (
        <EndgameSummary game={game} onDismiss={dismiss} onNewGame={startAgain} />
      )}
    </div>
  );
}

function TurnResolutionOverlay({
  game,
  notice,
  tableMode,
}: {
  game: GameState;
  notice: AutomaticTurnNotice | null;
  tableMode: boolean;
}) {
  if (!notice) return <span className="sr-only" aria-live="polite" />;
  const playerIndex = game.players.findIndex((player) => player.id === notice.playerId);
  const direction = tableMode && playerIndex >= 0 && game.players.length >= 2
    ? TABLE_DIRECTIONS[game.players.length as 2 | 3 | 4]?.[playerIndex]
    : null;
  const copy = automaticTurnFeedbackCopy(notice);

  return (
    <div
      className={`turn-resolution-overlay ${notice.outcome} ${direction ? `direction-${direction}` : ""}`}
      style={{ "--turn-resolution-duration": `${TURN_RESOLUTION_FEEDBACK_MS}ms` } as TurnResolutionStyle}
      role="status"
      aria-live="polite"
      aria-label={`${notice.playerName}: ${copy.label}`}
    >
      <div className="turn-resolution-copy">
        <span>{notice.playerName}</span>
        <strong>{copy.label}</strong>
        <small>{copy.detail}</small>
      </div>
    </div>
  );
}

function GameFeedbackOverlays({
  game,
  notice,
  tableMode,
  onNewGame,
}: {
  game: GameState;
  notice: AutomaticTurnNotice | null;
  tableMode: boolean;
  onNewGame: () => void;
}) {
  const layer = selectGameFeedbackLayer(game.phase, notice !== null);
  if (layer === "turn-resolution") {
    return <TurnResolutionOverlay game={game} notice={notice} tableMode={tableMode} />;
  }
  if (layer === "endgame") {
    return <EndgameOverlay game={game} tableMode={tableMode} onNewGame={onNewGame} />;
  }
  return null;
}

function IpadScoreSheet({
  game,
  playerIndex,
  seat,
  onSubmit,
}: {
  game: GameState;
  playerIndex: number;
  seat: TableSeat;
  onSubmit: (playerId: string, color?: Color, value?: number) => void;
}) {
  const player = game.players[playerIndex];
  const isActive = playerIndex === game.activeIndex;
  const whitePending = game.phase === "white" && game.whitePending.includes(playerIndex);
  const canAct = player.kind === "human" && (whitePending || (game.phase === "color" && isActive));
  const legal = canAct ? legalOptions(game, player.id) : [];
  const legalCells = new Set(
    legal.filter((option) => option.type === "mark").map((option) => `${option.color}-${option.value}`),
  );
  const preview = game.phase === "white" && isActive ? previewColorOptions(game, player.id) : [];
  const previewCells = new Set(preview.map((option) => `${option.color}-${option.value}`));
  const status = game.phase === "gameover"
    ? game.winnerIds.includes(player.id) ? "Winner" : "Final"
    : game.phase === "roll"
      ? isActive ? "Ready to roll" : "Waiting"
    : game.phase === "white"
      ? whitePending ? "White action open" : "White action done"
      : isActive ? "Color action" : "Waiting";

  return (
    <article
      className={`ipad-sheet seat-${seat} ${isActive ? "active" : ""} ${canAct ? "interactive" : ""} ${game.phase === "white" && !whitePending ? "resolved" : ""}`}
      style={{ "--player-accent": PLAYER_ACCENT_HEX[player.accent] } as AccentStyle}
      aria-label={`${player.name} score sheet, ${status}`}
    >
      <header className="ipad-sheet-header">
        <div className="ipad-player-name">
          <span className="player-color-dot" aria-hidden="true" />
          <div><strong>{player.name}</strong><small>{status}</small></div>
        </div>
        <div className="ipad-sheet-actions">
          <div className="ipad-live-stat"><small>Live score</small><strong>{playerScore(player)}</strong></div>
          <div className={`ipad-live-stat ${player.penalties > 0 ? "penalty" : ""}`}><small>Fehlwürfe</small><strong>{player.penalties}/4</strong></div>
          {game.phase !== "gameover" && game.phase !== "roll" && (
            <button onClick={() => onSubmit(player.id)} disabled={!canAct}>
              {canAct ? `Pass ${game.phase}` : game.phase === "white" ? "✓ Done" : "Waiting"}
            </button>
          )}
        </div>
      </header>

      <div className="ipad-rows">
        {COLORS.map((color) => {
          const row = player.rows[color];
          const rowLocked = game.lockedRows.includes(color);
          const lastMark = row.marks.at(-1) ?? -1;
          return (
            <div className={`ipad-score-row ${color} ${rowLocked ? "row-locked" : ""}`} key={color}>
              <span className="ipad-row-label">{COLOR_LABELS[color].slice(0, 1)}</span>
              <div className="ipad-number-track">
                {ROW_VALUES[color].map((value, index) => {
                  const marked = row.marks.includes(index);
                  const skipped = !marked && index < lastMark;
                  const lockedOut = rowLocked && !marked;
                  const actionable = legalCells.has(`${color}-${value}`);
                  const future = previewCells.has(`${color}-${value}`);
                  return (
                    <button
                      key={value}
                      className={`ipad-number ${marked ? "marked" : ""} ${skipped ? "skipped" : ""} ${lockedOut ? "locked-out" : ""} ${future ? "future" : ""} ${actionable ? "actionable" : ""}`}
                      onClick={() => actionable && onSubmit(player.id, color, value)}
                      disabled={!actionable}
                      aria-label={`${player.name}, ${color} ${value}${lockedOut ? ", unavailable because the row is locked" : actionable ? ", available now" : future ? ", possible color move next" : ""}`}
                    >
                      <span>{value}</span>
                      {marked && <i aria-hidden="true" />}
                    </button>
                  );
                })}
                <div className={`ipad-lock ${rowLocked ? "locked" : ""}`}>
                  <span aria-hidden="true">{rowLocked ? "×" : "⌁"}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function IpadDiceHub({
  game,
  historyStatus,
  activeDirection,
  rollReady,
  isRolling,
  onRoll,
  onExit,
  onNewGame,
}: {
  game: GameState;
  historyStatus: GameHistorySyncStatus;
  activeDirection: TableDirection;
  rollReady: boolean;
  isRolling: boolean;
  onRoll: () => void;
  onExit: () => void;
  onNewGame: () => void;
}) {
  const activePlayer = game.players[game.activeIndex];
  const colorOptions = game.phase === "white"
    ? previewColorOptions(game, activePlayer.id)
    : game.phase === "color"
      ? legalOptions(game, activePlayer.id).filter((option) => option.type === "mark")
      : [];
  const valuesByColor = Object.fromEntries(
    COLORS.map((color) => [
      color,
      colorOptions
        .filter((option) => option.color === color && option.value !== undefined)
        .map((option) => option.value!)
        .sort((a, b) => a - b),
    ]),
  ) as Record<Color, number[]>;
  const openWhiteActions = game.whitePending.length;

  return (
    <section
      className="ipad-dice-hub"
      style={{ "--player-accent": PLAYER_ACCENT_HEX[activePlayer.accent] } as AccentStyle}
      aria-label="Shared dice"
    >
      <div className="ipad-hub-meta">
        <div className="ipad-hub-brand">
          <b>Q</b><span>Round {game.round}</span>
          <HistorySyncIndicator status={historyStatus} compact />
        </div>
        <span className="ipad-hub-phase">
          {game.phase === "roll" ? "Roll" : game.phase === "white" ? `White action · ${openWhiteActions} open` : game.phase === "color" ? "Color action" : "Final"}
        </span>
        <div className="ipad-hub-actions">
          <button onClick={onNewGame}>New</button>
          <button className="ipad-exit" onClick={onExit}>Exit</button>
        </div>
      </div>
      <div className="ipad-hub-main">
        <div className="ipad-dice-stage" aria-live="polite">
          <div className={`ipad-dice-row ${isRolling ? "rolling" : ""}`}>
            <Dice value={game.dice.white[0]} emphasis={game.phase === "roll" || game.phase === "gameover" ? "normal" : "current"} concealed={game.phase === "roll"} />
            <Dice value={game.dice.white[1]} emphasis={game.phase === "roll" || game.phase === "gameover" ? "normal" : "current"} concealed={game.phase === "roll"} />
            <span className="ipad-dice-divider" aria-hidden="true" />
            {COLORS.map((color) => game.dice.colored[color] !== null && (
              <Dice
                key={color}
                value={game.dice.colored[color]!}
                color={color}
                emphasis={game.phase === "white" ? "next" : game.phase === "color" ? "current" : "normal"}
                caption={game.phase !== "roll" && valuesByColor[color].length ? valuesByColor[color].join(" / ") : undefined}
                concealed={game.phase === "roll"}
              />
            ))}
          </div>
          {game.phase === "roll" && rollReady && !isRolling && (
            <button className={`ipad-roll-button direction-${activeDirection}`} onClick={onRoll}>
              <span>Roll dice</span><i aria-hidden="true">→</i>
            </button>
          )}
          {game.phase === "roll" && isRolling && <span className="ipad-rolling-label">Rolling…</span>}
        </div>
      </div>
    </section>
  );
}

function IpadTable({
  game,
  historyStatus,
  rollReady,
  isRolling,
  feedbackBlocked,
  onRoll,
  onSubmit,
  onExit,
  onNewGame,
}: {
  game: GameState;
  historyStatus: GameHistorySyncStatus;
  rollReady: boolean;
  isRolling: boolean;
  feedbackBlocked: boolean;
  onRoll: () => void;
  onSubmit: (playerId: string, color?: Color, value?: number) => void;
  onExit: () => void;
  onNewGame: () => void;
}) {
  const seats = TABLE_SEATS[game.players.length as 2 | 3 | 4];
  const directions = TABLE_DIRECTIONS[game.players.length as 2 | 3 | 4];
  const activePlayer = game.players[game.activeIndex];
  const activeDirection = directions[game.activeIndex];
  return (
    <main className="ipad-shell">
      <div className="ipad-arena">
        <div className={`ipad-score-grid player-count-${game.players.length}`}>
          {game.players.map((_, index) => (
            <IpadScoreSheet key={game.players[index].id} game={game} playerIndex={index} seat={seats[index]} onSubmit={onSubmit} />
          ))}
        </div>
        <IpadDiceHub game={game} historyStatus={historyStatus} activeDirection={activeDirection} rollReady={rollReady} isRolling={isRolling} onRoll={onRoll} onExit={onExit} onNewGame={onNewGame} />
        {game.phase === "roll" && !rollReady && !isRolling && !feedbackBlocked && (
          <div
            className={`active-player-transition direction-${activeDirection}`}
            style={{ "--player-accent": PLAYER_ACCENT_HEX[activePlayer.accent] } as AccentStyle}
            role="status"
            aria-live="polite"
          >
            <div className="active-player-transition-copy">
              <span>Next player</span>
              <strong>{activePlayer.name}</strong>
            </div>
            <i className="active-player-direction" aria-hidden="true">→</i>
          </div>
        )}
      </div>
      <div className="portrait-hint">Rotate the iPad to landscape for the shared table view.</div>
    </main>
  );
}

export default function GameClient() {
  const [game, setGame] = useState(() => createGame({ seed: 0x51a7c0de }));
  const gameRef = useRef(game);
  const historyRef = useRef<GameHistoryRecorder | null>(null);
  const historyGenerationRef = useRef(0);
  const [historyStatus, setHistoryStatus] =
    useState<GameHistorySyncStatus>("waiting");
  const [newGameOpen, setNewGameOpen] = useState(true);
  const [hasStarted, setHasStarted] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [tableMode, setTableMode] = useState(false);
  const [readyRollKey, setReadyRollKey] = useState<string | null>(null);
  const [isRolling, setIsRolling] = useState(false);
  const [turnNotices, setTurnNotices] = useState<AutomaticTurnNotice[]>([]);
  const activeTurnNotice = turnNotices[0] ?? null;
  const hasTurnNotice = activeTurnNotice !== null;
  const actor = currentActor(game);
  const legal = actor ? legalOptions(game, actor.id) : [];
  const viewedPlayer = actor?.kind === "human" ? actor : game.players[0];
  const assessment = strengthEstimate(game, viewedPlayer.id);
  const lastAssessment = game.assessments[viewedPlayer.id]?.at(-1);
  const scoreRatio =
    assessment.scoreRatio === null
      ? "—"
      : `${Math.round(assessment.scoreRatio * 100)}%`;
  const shadowScore =
    assessment.shadowScore === null
      ? "—"
      : String(assessment.shadowScore);
  const scoreDifference =
    assessment.scoreDifference === null
      ? null
      : `${assessment.scoreDifference > 0 ? "+" : ""}${assessment.scoreDifference} pts`;
  const comparisonBand =
    assessment.shadowScore === null
      ? "Trainer only"
      : assessment.scoreDifference === 0 && assessment.scoreRatio === null
        ? "Collecting"
        : assessment.scoreDifference !== null && assessment.scoreDifference > 0
          ? "Ahead"
          : assessment.scoreDifference !== null && assessment.scoreDifference < 0
            ? "Behind"
            : "Level";
  const comparisonStatus = scoreDifference
    ? `${comparisonBand} · ${scoreDifference}`
    : comparisonBand;
  const activePlayer = game.players[game.activeIndex];
  const isViewedPlayerActive = viewedPlayer.id === activePlayer.id;
  const rollKey = game.phase === "roll" ? `${game.rngSeed}-${game.round}-${game.activeIndex}` : null;
  const rollReady = rollKey !== null && readyRollKey === rollKey;

  function replaceHistoryRecorder(initialState: GameState, mode: "trainer" | "local") {
    const previousRecorder = historyRef.current;
    const generation = historyGenerationRef.current + 1;
    historyGenerationRef.current = generation;
    setHistoryStatus("waiting");
    previousRecorder?.flushOnPageHide();
    previousRecorder?.retire();
    historyRef.current = new GameHistoryRecorder(initialState, mode, {
      onStatusChange: (status) => {
        if (historyGenerationRef.current === generation) {
          setHistoryStatus(status);
        }
      },
    });
  }

  useEffect(() => {
    const flushOnPageHide = () => historyRef.current?.flushOnPageHide();
    const retryPendingHistory = () => historyRef.current?.retryNow();
    const retryWhenVisible = () => {
      if (document.visibilityState === "visible") retryPendingHistory();
    };
    window.addEventListener("pagehide", flushOnPageHide);
    window.addEventListener("online", retryPendingHistory);
    document.addEventListener("visibilitychange", retryWhenVisible);
    return () => {
      window.removeEventListener("pagehide", flushOnPageHide);
      window.removeEventListener("online", retryPendingHistory);
      document.removeEventListener("visibilitychange", retryWhenVisible);
      historyRef.current?.flushOnPageHide();
      historyRef.current?.retire();
      historyRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!rollKey || (tableMode && hasTurnNotice)) return;
    const timer = window.setTimeout(() => setReadyRollKey(rollKey), 950);
    return () => window.clearTimeout(timer);
  }, [hasTurnNotice, rollKey, tableMode]);

  useEffect(() => {
    if (!activeTurnNotice) return;
    const timer = window.setTimeout(() => {
      setTurnNotices((current) => current.slice(1));
    }, TURN_RESOLUTION_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [activeTurnNotice]);

  const legalCells = new Set(
    legal.filter((option) => option.type === "mark").map((option) => `${option.color}-${option.value}`),
  );
  const colorPreview = game.phase === "white" && isViewedPlayerActive
    ? previewColorOptions(game, viewedPlayer.id)
    : [];
  const previewCells = new Set(
    colorPreview.map((option) => `${option.color}-${option.value}`),
  );
  const previewValues = Object.fromEntries(
    COLORS.map((color) => [
      color,
      colorPreview
        .filter((option) => option.color === color && option.value !== undefined)
        .map((option) => option.value!)
        .sort((a, b) => a - b),
    ]),
  ) as Record<Color, number[]>;

  function applyAndRecord(command: GameCommand) {
    const current = gameRef.current;
    const firstState = applyCommand(current, command);
    if (firstState === current) return;

    const automationResult = advanceAutomationsWithTrace(firstState);
    historyRef.current?.record([
      {
        command,
        beforePhase: current.phase,
        beforeRound: current.round,
        state: firstState,
      },
      ...automationResult.steps,
    ]);
    gameRef.current = automationResult.state;
    setGame(automationResult.state);
    if (automationResult.notices.length > 0) {
      setTurnNotices((currentNotices) => [...currentNotices, ...automationResult.notices]);
    }
  }

  function submitForPlayer(playerId: string, color?: Color, value?: number) {
    const command = color && value
      ? { type: "mark" as const, playerId, color, value }
      : { type: "pass" as const, playerId };
    applyAndRecord(command);
  }

  function submit(color?: Color, value?: number) {
    if (!actor || actor.kind !== "human") return;
    submitForPlayer(actor.id, color, value);
  }

  function rollDiceManually() {
    if (game.phase !== "roll" || !rollReady || isRolling || activePlayer.kind !== "human") return;
    setIsRolling(true);
    setReadyRollKey(null);
    window.setTimeout(() => {
      const current = gameRef.current;
      if (current.phase === "roll") {
        const roller = current.players[current.activeIndex];
        applyAndRecord({ type: "roll", playerId: roller.id });
      }
      setIsRolling(false);
    }, 560);
  }

  function enterTableMode() {
    setTableMode(true);
    const fullscreenRoot = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const fullscreenDocument = document as Document & { webkitFullscreenElement?: Element | null };
    if (!document.fullscreenElement && !fullscreenDocument.webkitFullscreenElement) {
      if (fullscreenRoot.requestFullscreen) {
        void fullscreenRoot.requestFullscreen({ navigationUI: "hide" }).catch(() => undefined);
      } else {
        fullscreenRoot.webkitRequestFullscreen?.();
      }
    }
  }

  function exitTableMode() {
    setTableMode(false);
    const fullscreenDocument = document as Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void };
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else if (fullscreenDocument.webkitFullscreenElement) fullscreenDocument.webkitExitFullscreen?.();
  }

  function startGame(humanCount: number, botCount: number, difficulty: Difficulty, humanNames: string[], startInTableMode: boolean) {
    const initial = createGame({
      humanCount,
      botCount,
      difficulty,
      humanNames,
      seed: randomGameSeed(),
      randomizeStart: true,
    });
    replaceHistoryRecorder(initial, botCount > 0 ? "trainer" : "local");
    const opening = advanceAutomationsWithTrace(initial);
    if (opening.steps.length > 0) historyRef.current?.record(opening.steps);
    gameRef.current = opening.state;
    setGame(opening.state);
    setIsRolling(false);
    setReadyRollKey(null);
    setTurnNotices(opening.notices);
    setHasStarted(true);
    setNewGameOpen(false);
    if (startInTableMode) enterTableMode();
    else exitTableMode();
  }

  const prompt = game.phase === "gameover"
    ? game.winnerIds.includes(viewedPlayer.id) ? "Game complete — you won" : "Game complete"
    : game.phase === "roll"
      ? rollReady ? `${activePlayer.name} · ready to roll` : `${activePlayer.name} is now active`
    : game.phase === "white"
      ? `White sum ${game.dice.white[0] + game.dice.white[1]} · choose one row`
      : `${game.players[game.activeIndex].name}'s color action`;
  const sheetAccent = { "--player-accent": PLAYER_ACCENT_HEX[viewedPlayer.accent] } as AccentStyle;
  const coloredDiceEmphasis: DiceEmphasis = game.phase === "white"
    ? isViewedPlayerActive ? "next" : "muted"
    : game.phase === "color" ? "current" : "normal";

  if (tableMode && game.players.length >= 2 && game.players.every((player) => player.kind === "human")) {
    return (
      <>
        <IpadTable
          game={game}
          historyStatus={historyStatus}
          rollReady={rollReady}
          isRolling={isRolling}
          feedbackBlocked={hasTurnNotice}
          onRoll={rollDiceManually}
          onSubmit={submitForPlayer}
          onExit={exitTableMode}
          onNewGame={() => setNewGameOpen(true)}
        />
        <GameFeedbackOverlays game={game} notice={activeTurnNotice} tableMode onNewGame={() => setNewGameOpen(true)} />
        <NewGameDialog open={newGameOpen} required={!hasStarted} onClose={() => setNewGameOpen(false)} onStart={startGame} />
        <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">Q</div>
          <div><h1>Qwixx Strength Lab</h1><p>Play · measure · improve</p></div>
        </div>
        <nav className="top-actions" aria-label="Game actions">
          <HistorySyncIndicator status={historyStatus} />
          <span className="mode-chip">{game.players.filter((player) => player.kind === "human").length > 1 ? "Local multiplayer" : "Training match"}</span>
          <Link className="quiet-button history-link-button topbar-history" href="/history">History</Link>
          {game.players.length >= 2 && game.players.every((player) => player.kind === "human") && (
            <button className="quiet-button topbar-ipad" onClick={enterTableMode}>iPad mode</button>
          )}
          <button className="quiet-button topbar-rules" onClick={() => setRulesOpen(true)}>Rules</button>
          <button className="dark-button topbar-new-game" onClick={() => setNewGameOpen(true)}>New game</button>
        </nav>
      </header>

      <div className="workspace">
        <section className="board-panel player-sheet" style={sheetAccent} aria-label={`${viewedPlayer.name} score sheet`}>
          <div className="board-heading">
            <div>
              <p className="eyebrow player-eyebrow"><span className="player-color-dot" />Round {game.round} · {activePlayer.name} active</p>
              <h2>{viewedPlayer.name === "You" ? "Your score sheet" : `${viewedPlayer.name}'s score sheet`}</h2>
            </div>
            <div className="score-badge"><span>Live score</span><strong>{playerScore(viewedPlayer)}</strong></div>
          </div>
          {game.phase === "white" && isViewedPlayerActive && (
            <div className="option-legend" aria-label="Move option key">
              <span><i className="option-swatch now" aria-hidden="true" />White sum · now</span>
              <span><i className="option-swatch later" aria-hidden="true" />Colored sum · next</span>
            </div>
          )}
          <div className="rows">
            {COLORS.map((color) => {
              const row = viewedPlayer.rows[color];
              const rowLocked = game.lockedRows.includes(color);
              const lastMark = row.marks.at(-1) ?? -1;
              return (
                <div className={`score-row ${color}`} key={color}>
                  <span className="row-label">{COLOR_LABELS[color]}</span>
                  <div className="number-track">
                    {ROW_VALUES[color].map((value, index) => {
                      const marked = row.marks.includes(index);
                      const skipped = !marked && (index < lastMark || rowLocked);
                      const actionable = actor?.id === viewedPlayer.id && legalCells.has(`${color}-${value}`);
                      const preview = previewCells.has(`${color}-${value}`);
                      return (
                        <button
                          key={value}
                          className={`number-cell ${marked ? "marked" : ""} ${skipped ? "skipped" : ""} ${preview ? "future-action" : ""} ${actionable ? "actionable" : ""}`}
                          onClick={() => actionable && submit(color, value)}
                          disabled={!actionable}
                          aria-label={`${color} ${value}${marked ? ", marked" : skipped ? ", skipped" : actionable && preview ? ", legal white move now and possible colored move next" : actionable ? ", legal white move now" : preview ? ", possible colored move next" : ""}`}
                        >
                          <span>{value}</span>
                          {marked && <i aria-hidden="true" />}
                        </button>
                      );
                    })}
                    <div className={`lock-cell ${rowLocked ? "locked" : ""}`} aria-label={`${color} row ${rowLocked ? "locked" : "open"}`}>
                      <span aria-hidden="true">{rowLocked ? "×" : "⌁"}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="dice-section">
            <div className="section-title">
              <div><p className="eyebrow">Current roll</p><h3>Six dice</h3></div>
              <div className="phase-guide" aria-label="Turn phases">
                <span className={game.phase === "roll" ? "active" : "done"}>Roll</span>
                <span className={game.phase === "white" ? "active" : "done"}>1 · White sum</span>
                <span className={game.phase === "color" ? "active" : isViewedPlayerActive && game.phase === "white" ? "next" : ""}>2 · Active player color</span>
              </div>
            </div>
            <div className={`dice-row ${isRolling ? "rolling" : ""}`}>
              <Dice value={game.dice.white[0]} emphasis={game.phase === "roll" || game.phase === "gameover" ? "normal" : "current"} caption={game.phase === "white" ? "Now" : game.phase === "color" ? "Combine" : undefined} concealed={game.phase === "roll"} />
              <Dice value={game.dice.white[1]} emphasis={game.phase === "roll" || game.phase === "gameover" ? "normal" : "current"} caption={game.phase === "white" ? "Now" : game.phase === "color" ? "Combine" : undefined} concealed={game.phase === "roll"} />
              <span className="dice-divider" aria-hidden="true" />
              {COLORS.map((color) => game.dice.colored[color] !== null && (
                <Dice
                  key={color}
                  value={game.dice.colored[color]!}
                  color={color}
                  emphasis={coloredDiceEmphasis}
                  caption={game.phase === "white"
                    ? isViewedPlayerActive
                      ? previewValues[color].length
                        ? `Next: ${previewValues[color].join(" / ")}`
                        : "No legal sum"
                      : "Active player"
                    : game.phase === "color" ? "Combine" : undefined}
                  concealed={game.phase === "roll"}
                />
              ))}
            </div>
            <p className="dice-context">
              {game.phase === "roll"
                ? "The dice remain concealed until the active player rolls. Score-sheet options appear with the new pips."
                : game.phase === "white"
                ? isViewedPlayerActive
                  ? "Solid cells use the white sum now. Dashed cells preview your colored options next; they update after your white choice."
                  : `Use only the white sum now. The muted color dice are reserved for ${activePlayer.name}.`
                : game.phase === "color"
                  ? `${activePlayer.name} may combine either white die with one color die.`
                  : "This roll is complete."}
            </p>
          </div>
        </section>

        <aside className="side-panel" aria-label="Turn and players">
          <section className="action-card">
            <div className="turn-indicator"><span className="pulse-dot" /><p>{prompt}</p></div>
            <h2>{actor?.name ?? "Final scores"}</h2>
            <p className="action-help">{game.phase === "gameover" ? "Review the scores or begin another match." : game.phase === "roll" ? rollReady ? "Roll the dice to reveal this round's options." : "The active player is changing." : legalCells.size ? "Select a highlighted number, or pass." : "No useful mark is available. You can pass."}</p>
            {game.phase === "roll" ? (
              <button className="primary-button" onClick={rollDiceManually} disabled={!rollReady || isRolling || actor?.kind !== "human"}>{isRolling ? "Rolling…" : "Roll dice"}</button>
            ) : game.phase !== "gameover" ? (
              <button className="primary-button" onClick={() => submit()} disabled={actor?.kind !== "human"}>{game.phase === "white" ? "Pass white" : "Pass color"}</button>
            ) : (
              <button className="primary-button" onClick={() => setNewGameOpen(true)}>Play again</button>
            )}
          </section>

          <section className="players-card">
            <div className="card-title"><div><p className="eyebrow">Table</p><h3>Players</h3></div><span>{game.lockedRows.length}/2 locks</span></div>
            <div className="player-list">
              {game.players.map((player, index) => (
                <article
                  className={index === game.activeIndex ? "player active" : "player"}
                  style={{ "--player-accent": PLAYER_ACCENT_HEX[player.accent] } as AccentStyle}
                  key={player.id}
                >
                  <div className="avatar">{player.name.slice(0, 1)}</div>
                  <div className="player-meta">
                    <strong>{player.name}</strong>
                    <span>{player.kind === "bot" ? `${player.difficulty} agent` : "human"}{index === game.activeIndex ? " · active" : ""}</span>
                  </div>
                  <div className="player-score"><strong>{playerScore(player)}</strong><span>{player.penalties}/4 Fehlwürfe</span></div>
                  <MiniRows player={player} lockedRows={game.lockedRows} />
                </article>
              ))}
            </div>
          </section>

        </aside>

        <aside className="secondary-panel" aria-label="Analysis and activity">
          <section className="strength-card">
            <div className="card-title"><div><p className="eyebrow">Live analysis</p><h3>Race benchmark</h3></div><span className="provisional">Provisional · Signal v4</span></div>
            <div className="rating-line"><strong>{scoreRatio}</strong><div><span>{comparisonStatus}</span><small>score ratio</small></div></div>
            <div className="score-comparison" aria-label="Current score comparison">
              <div><span>You</span><strong>{assessment.playerScore}</strong></div>
              <div><span>{assessment.shadowFinished ? "Seat shadow · final" : "Seat shadow"}</span><strong>{shadowScore}</strong></div>
            </div>
            {lastAssessment && (
              <div className={`move-review ${lastAssessment.quality < 0.55 ? "warning" : ""}`}>
                <span>Last decision</span>
                <strong>{lastAssessment.quality > 0.9 ? "Excellent" : lastAssessment.quality > 0.7 ? "Solid" : "Review"}</strong>
                <small>{lastAssessment.chosen === lastAssessment.best ? `Best: ${lastAssessment.best}` : `Played ${lastAssessment.chosen} · best ${lastAssessment.best}`}</small>
              </div>
            )}
            <p className="method-note">Signal v4 compares your score with an Expert Race-to-Lock seat shadow in your exact game. It receives the same rolls, opponent actions, shared row locks, and game end, but keeps its own private score sheet and never affects the table. The ratio can exceed 100%. Move review also uses Race-to-Lock.</p>
          </section>

          <section className="activity-card">
            <div className="card-title"><div><p className="eyebrow">Recent</p><h3>Game log</h3></div></div>
            <ul>{game.events.slice(0, 4).map((event) => <li key={event.id}>{event.text}</li>)}</ul>
          </section>
        </aside>
      </div>
      <footer><span>Rules-aligned standard Qwixx engine</span><span>State v4 · command architecture ready for online rooms</span></footer>
      <GameFeedbackOverlays game={game} notice={activeTurnNotice} tableMode={false} onNewGame={() => setNewGameOpen(true)} />
      <NewGameDialog open={newGameOpen} required={!hasStarted} onClose={() => setNewGameOpen(false)} onStart={startGame} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </main>
  );
}

function randomGameSeed(): number {
  const values = new Uint32Array(1);
  globalThis.crypto.getRandomValues(values);
  return values[0] || 1;
}
