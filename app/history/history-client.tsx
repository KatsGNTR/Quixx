"use client";

import { useEffect, useMemo, useState } from "react";
import {
  COLORS,
  playerScore,
  rowScore,
  ROW_VALUES,
  type Color,
  type GameState,
} from "@/lib/qwixx";
import type {
  HistoryGame,
  HistoryListItem,
  HistoryPage,
  HistoryTrendResponse,
} from "@/lib/game-history-access";
import { prepareReplay, replayStateAt } from "@/lib/game-replay";
import ScoreTrendChart from "./score-trend-chart";

const DATE_FORMAT = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
});

const COLOR_LABELS: Record<Color, string> = {
  red: "Red",
  yellow: "Yellow",
  green: "Green",
  blue: "Blue",
};

export default function HistoryClient() {
  const [games, setGames] = useState<HistoryListItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [listStatus, setListStatus] = useState<"loading" | "ready" | "error">("loading");
  const [listError, setListError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedGame, setSelectedGame] = useState<HistoryGame | null>(null);
  const [detailStatus, setDetailStatus] = useState<"idle" | "loading" | "error">("idle");
  const [detailError, setDetailError] = useState<string | null>(null);
  const [sequence, setSequence] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [trendData, setTrendData] = useState<HistoryTrendResponse | null>(null);
  const [trendStatus, setTrendStatus] = useState<"loading" | "ready" | "error">("loading");
  const [trendError, setTrendError] = useState<string | null>(null);

  async function loadPage(cursor: string | null, append: boolean) {
    if (append) setLoadingMore(true);
    else setListStatus("loading");
    setListError(null);
    try {
      const query = new URLSearchParams({ limit: "10" });
      if (cursor) query.set("cursor", cursor);
      const response = await fetch(`/api/history?${query}`, { cache: "no-store" });
      const body = (await response.json()) as HistoryPage & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not load game history.");
      setGames((current) => append ? [...current, ...body.games] : body.games);
      setNextCursor(body.nextCursor);
      setListStatus("ready");
    } catch (error) {
      setListError(error instanceof Error ? error.message : "Could not load game history.");
      if (!append) setListStatus("error");
    } finally {
      setLoadingMore(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPage(null, false);
      void loadTrends();
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function loadTrends() {
    setTrendStatus("loading");
    setTrendError(null);
    try {
      const response = await fetch("/api/history/trends", { cache: "no-store" });
      const body = (await response.json()) as HistoryTrendResponse & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not load score trends.");
      setTrendData(body);
      setTrendStatus("ready");
    } catch (error) {
      setTrendError(error instanceof Error ? error.message : "Could not load score trends.");
      setTrendStatus("error");
    }
  }

  async function openGame(gameId: string) {
    setPlaying(false);
    setDetailStatus("loading");
    setDetailError(null);
    try {
      const response = await fetch(`/api/history/${gameId}`, { cache: "no-store" });
      const body = (await response.json()) as HistoryGame & { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not load the replay.");
      setSelectedGame(body);
      setSequence(0);
      setSelectedPlayerId(body.initialState.players[0]?.id ?? null);
      setDetailStatus("idle");
    } catch (error) {
      setSelectedGame(null);
      setDetailError(error instanceof Error ? error.message : "Could not load the replay.");
      setDetailStatus("error");
    }
  }

  const replay = useMemo(
    () => selectedGame ? prepareReplay(selectedGame) : null,
    [selectedGame],
  );
  const replayState = useMemo(
    () => replay ? replayStateAt(replay, sequence) : null,
    [replay, sequence],
  );

  useEffect(() => {
    if (!playing || !replay?.supported) return;
    const timer = window.setInterval(() => {
      setSequence((current) => {
        if (current >= replay.maxSequence) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 650);
    return () => window.clearInterval(timer);
  }, [playing, replay]);

  async function deleteGame() {
    if (!selectedGame || !window.confirm("Delete this game and its replay permanently?")) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/history/${selectedGame.gameId}`, { method: "DELETE" });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? "Could not delete the game.");
      setGames((current) => current.filter((game) => game.gameId !== selectedGame.gameId));
      setTrendData((current) => current
        ? { ...current, games: current.games.filter((game) => game.gameId !== selectedGame.gameId) }
        : current);
      setSelectedGame(null);
      setPlaying(false);
      setDetailError(null);
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : "Could not delete the game.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="history-workspace">
      <section className="history-intro">
        <div>
          <p className="eyebrow">Your private archive</p>
          <h1>Completed games</h1>
          <p>Review every decision, export a portable copy, or delete a game permanently.</p>
        </div>
        <aside>
          <strong>Private by default</strong>
          <p>Only games owned by this signed-in account appear here. In local table games, the signed-in host owns the game. Anonymous games are never attached to an account or shown in history.</p>
          <small>Completed games are retained for up to 24 months unless you delete them first.</small>
        </aside>
      </section>

      <ScoreTrendChart
        data={trendData}
        status={trendStatus}
        error={trendError}
        onRetry={() => void loadTrends()}
      />

      <div className="history-grid">
        <section className="history-list-panel" aria-labelledby="history-list-title">
          <div className="history-section-head">
            <div><p className="eyebrow">Archive</p><h2 id="history-list-title">Games</h2></div>
            {listStatus === "ready" && <span>{games.length} loaded</span>}
          </div>

          {listStatus === "loading" && <HistoryMessage title="Loading games…" copy="Fetching your private archive." />}
          {listStatus === "error" && (
            <HistoryMessage title="History unavailable" copy={listError ?? "Please try again."}>
              <button onClick={() => void loadPage(null, false)}>Try again</button>
            </HistoryMessage>
          )}
          {listStatus === "ready" && games.length === 0 && (
            <HistoryMessage title="No completed games yet" copy="Finish a signed-in training or local game and it will appear here." />
          )}
          {games.length > 0 && (
            <ol className="history-game-list">
              {games.map((game) => (
                <li key={game.gameId}>
                  <button
                    className={selectedGame?.gameId === game.gameId ? "selected" : ""}
                    onClick={() => void openGame(game.gameId)}
                  >
                    <span className="history-game-title">
                      <strong>{game.mode === "local" ? "Local table" : "Training match"}</strong>
                      <time dateTime={game.completedAt}>{formatDate(game.completedAt)}</time>
                    </span>
                    <span className="history-game-meta">
                      {game.humanCount} human{game.humanCount === 1 ? "" : "s"} · {game.botCount} bot{game.botCount === 1 ? "" : "s"} · {game.finalStats.round} rounds
                    </span>
                    <span className="history-result">
                      {winnerNames(game)}
                      <i>{game.latestSequence} moves</i>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
          {listError && listStatus === "ready" && <p className="history-inline-error" role="alert">{listError}</p>}
          {nextCursor && (
            <button className="history-load-more" disabled={loadingMore} onClick={() => void loadPage(nextCursor, true)}>
              {loadingMore ? "Loading…" : "Load older games"}
            </button>
          )}
        </section>

        <section className="history-replay-panel" aria-labelledby="replay-title">
          {detailStatus === "loading" && <HistoryMessage title="Loading replay…" copy="Checking the saved command stream." />}
          {detailStatus === "error" && <HistoryMessage title="Replay unavailable" copy={detailError ?? "Please try again."} />}
          {detailStatus === "idle" && !selectedGame && <HistoryMessage title="Select a game" copy="Choose a completed game to inspect its score sheets and replay every move." />}
          {selectedGame && replay && (
            <>
              <div className="history-section-head replay-heading">
                <div>
                  <p className="eyebrow">Deterministic replay</p>
                  <h2 id="replay-title">{formatDate(selectedGame.completedAt)}</h2>
                </div>
                <div className="history-game-actions">
                  <a href={`/api/history/${selectedGame.gameId}/export`} download>Export JSON</a>
                  <button className="danger" disabled={deleting} onClick={() => void deleteGame()}>{deleting ? "Deleting…" : "Delete"}</button>
                </div>
              </div>
              {!replay.supported ? (
                <HistoryMessage title="Replay not supported" copy={replay.error ?? "This replay cannot be shown safely."} />
              ) : replayState ? (
                <ReplayViewer
                  game={selectedGame}
                  gameState={replayState}
                  sequence={sequence}
                  maxSequence={replay.maxSequence}
                  playing={playing}
                  selectedPlayerId={selectedPlayerId}
                  onSelectedPlayerId={setSelectedPlayerId}
                  onSequence={(next) => { setPlaying(false); setSequence(next); }}
                  onPlaying={setPlaying}
                />
              ) : null}
              {detailError && <p className="history-inline-error" role="alert">{detailError}</p>}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function ReplayViewer({
  game,
  gameState,
  sequence,
  maxSequence,
  playing,
  selectedPlayerId,
  onSelectedPlayerId,
  onSequence,
  onPlaying,
}: {
  game: HistoryGame;
  gameState: GameState;
  sequence: number;
  maxSequence: number;
  playing: boolean;
  selectedPlayerId: string | null;
  onSelectedPlayerId: (value: string) => void;
  onSequence: (value: number) => void;
  onPlaying: (value: boolean) => void;
}) {
  const player = gameState.players.find((candidate) => candidate.id === selectedPlayerId) ?? gameState.players[0];
  const move = sequence > 0 ? game.moves[sequence - 1] : null;
  return (
    <div className="replay-viewer">
      <div className="replay-status-line">
        <span>Round <strong>{gameState.round}</strong></span>
        <span>Phase <strong>{gameState.phase}</strong></span>
        <span>Move <strong>{sequence} / {maxSequence}</strong></span>
        <span>{move ? commandLabel(move.command, gameState) : "Initial setup"}</span>
      </div>
      <div className="replay-player-tabs" role="tablist" aria-label="Player score sheets">
        {gameState.players.map((candidate) => (
          <button
            key={candidate.id}
            className={candidate.id === player.id ? "active" : ""}
            role="tab"
            aria-selected={candidate.id === player.id}
            onClick={() => onSelectedPlayerId(candidate.id)}
          >
            {candidate.name}<span>{playerScore(candidate)}</span>
          </button>
        ))}
      </div>
      <div className="replay-sheet" aria-label={`${player.name} replay score sheet`}>
        <header><div><span>Score sheet</span><h3>{player.name}</h3></div><strong>{playerScore(player)}<small>points</small></strong></header>
        <div className="replay-rows">
          {COLORS.map((color) => {
            const row = player.rows[color];
            return (
              <div className={`replay-row ${color}`} key={color}>
                <strong>{COLOR_LABELS[color]}</strong>
                <div>
                  {ROW_VALUES[color].map((value, index) => (
                    <span className={row.marks.includes(index) ? "marked" : ""} key={value}>{value}</span>
                  ))}
                  <span className={row.lockMarked ? "lock marked" : "lock"}>⌑</span>
                </div>
                <b>{rowScore(row)}</b>
              </div>
            );
          })}
        </div>
        <footer>
          <span>Penalties <strong>{player.penalties} / 4</strong></span>
          <span>White dice <strong>{gameState.dice.white.join(" + ")}</strong></span>
          <span>Locked rows <strong>{gameState.lockedRows.length}</strong></span>
        </footer>
      </div>
      <div className="replay-controls" aria-label="Replay controls">
        <button onClick={() => onSequence(0)} disabled={sequence === 0}>Start</button>
        <button onClick={() => onSequence(sequence - 1)} disabled={sequence === 0} aria-label="Previous move">←</button>
        <button className="play" onClick={() => onPlaying(!playing)} disabled={maxSequence === 0 || sequence === maxSequence && !playing}>{playing ? "Pause" : "Play"}</button>
        <button onClick={() => onSequence(sequence + 1)} disabled={sequence === maxSequence} aria-label="Next move">→</button>
        <button onClick={() => onSequence(maxSequence)} disabled={sequence === maxSequence}>End</button>
        <input
          aria-label="Jump to replay move"
          type="range"
          min={0}
          max={maxSequence}
          value={sequence}
          onChange={(event) => onSequence(Number(event.target.value))}
        />
      </div>
    </div>
  );
}

function HistoryMessage({ title, copy, children }: { title: string; copy: string; children?: React.ReactNode }) {
  return <div className="history-message"><strong>{title}</strong><p>{copy}</p>{children}</div>;
}

function winnerNames(game: HistoryListItem): string {
  const winners = game.finalStats.players.filter((player) => player.won).map((player) => player.name);
  return winners.length > 0 ? `${winners.join(" & ")} won` : "Completed";
}

function commandLabel(command: HistoryGame["moves"][number]["command"], state: GameState): string {
  const player = state.players.find((candidate) => candidate.id === command.playerId)?.name ?? "Player";
  if (command.type === "roll") return `${player} rolled`;
  if (command.type === "pass") return `${player} passed`;
  return `${player} marked ${command.color} ${command.value}`;
}

function formatDate(value: string): string {
  return DATE_FORMAT.format(new Date(value));
}
