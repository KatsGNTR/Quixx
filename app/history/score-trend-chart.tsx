"use client";

import { type CSSProperties, useMemo, useState } from "react";
import {
  filterHistoryTrendGames,
  type HistoryTrendGame,
  type HistoryTrendResponse,
} from "@/lib/game-history-access";

const SERIES_COLORS = [
  "#b83b36",
  "#397b73",
  "#8f682d",
  "#536d9d",
  "#845f8f",
  "#b05f4d",
  "#477c45",
  "#765a43",
];
const PLOT_HEIGHT_RATIO = 5 / 12;

type SeriesStyle = CSSProperties & { "--series-color": string };

export default function ScoreTrendChart({
  data,
  status,
  error,
  onRetry,
}: {
  data: HistoryTrendResponse | null;
  status: "loading" | "ready" | "error";
  error: string | null;
  onRetry: () => void;
}) {
  const [playerName, setPlayerName] = useState("all");
  const [mode, setMode] = useState("all");
  const [playerCount, setPlayerCount] = useState("all");
  const games = useMemo(() => data?.games ?? [], [data]);
  const names = useMemo(() => {
    const byNormalizedName = new Map<string, string>();
    for (const game of games) {
      for (const player of game.players) {
        const normalized = player.name.toLocaleLowerCase();
        if (!byNormalizedName.has(normalized)) byNormalizedName.set(normalized, player.name);
      }
    }
    return [...byNormalizedName.values()].sort((left, right) => left.localeCompare(right));
  }, [games]);
  const filteredGames = useMemo(
    () => filterHistoryTrendGames(games, {
      playerName: playerName === "all" ? null : playerName,
      mode: mode === "all" ? null : mode as HistoryTrendGame["mode"],
      playerCount: playerCount === "all" ? null : Number(playerCount),
    }),
    [games, mode, playerCount, playerName],
  );

  return (
    <section className="history-trend-panel" aria-labelledby="score-trend-title">
      <div className="history-section-head trend-heading">
        <div>
          <p className="eyebrow">Performance over time</p>
          <h2 id="score-trend-title">Score trends</h2>
        </div>
        {status === "ready" && (
          <span>{filteredGames.length} game{filteredGames.length === 1 ? "" : "s"}</span>
        )}
      </div>

      <div className="trend-filters" aria-label="Score trend filters">
        <label>
          Player name
          <select value={playerName} onChange={(event) => setPlayerName(event.target.value)}>
            <option value="all">All names</option>
            {names.map((name) => <option value={name} key={name}>{name}</option>)}
          </select>
        </label>
        <label>
          Match type
          <select value={mode} onChange={(event) => setMode(event.target.value)}>
            <option value="all">Training and local</option>
            <option value="trainer">Training matches</option>
            <option value="local">Local matches</option>
          </select>
        </label>
        <label>
          Players
          <select value={playerCount} onChange={(event) => setPlayerCount(event.target.value)}>
            <option value="all">2, 3, and 4 players</option>
            <option value="2">2 players</option>
            <option value="3">3 players</option>
            <option value="4">4 players</option>
          </select>
        </label>
      </div>

      {status === "loading" && <TrendMessage title="Loading score trends…" copy="Collecting compact final scores from your private archive." />}
      {status === "error" && (
        <TrendMessage title="Score trends unavailable" copy={error ?? "Please try again."}>
          <button onClick={onRetry}>Try again</button>
        </TrendMessage>
      )}
      {status === "ready" && games.length === 0 && (
        <TrendMessage title="No scores yet" copy="Complete a signed-in training or local game to start this chart." />
      )}
      {status === "ready" && games.length > 0 && filteredGames.length === 0 && (
        <TrendMessage title="No matching games" copy="Change one or more filters to include another part of your history." />
      )}
      {status === "ready" && filteredGames.length > 0 && (
        <ScorePlot games={filteredGames} truncated={data?.truncated === true} />
      )}
    </section>
  );
}

function ScorePlot({ games, truncated }: { games: HistoryTrendGame[]; truncated: boolean }) {
  const series = buildSeries(games);
  const scores = games.flatMap((game) => game.players.map((player) => player.score));
  const yMin = Math.floor(Math.min(0, ...scores) / 10) * 10;
  let yMax = Math.ceil(Math.max(10, ...scores) / 10) * 10;
  if (yMin === yMax) yMax = yMin + 10;
  const yTicks = Array.from({ length: 5 }, (_, index) =>
    Math.round(yMax - (index / 4) * (yMax - yMin)),
  );
  const xTicks = [...new Set([1, Math.ceil(games.length / 2), games.length])];
  const xPosition = (gameIndex: number) => games.length === 1
    ? 50
    : 7 + (gameIndex / (games.length - 1)) * 90;
  const yPosition = (score: number) => 7 + ((yMax - score) / (yMax - yMin)) * 84;

  return (
    <div className="score-plot-wrap">
      <div className="score-plot-summary">
        <span>Game number →</span>
        <strong>{yMin} to {yMax} points</strong>
      </div>
      <div className="score-plot" role="img" aria-label={`Final scores across ${games.length} chronological filtered games, ranging from ${Math.min(...scores)} to ${Math.max(...scores)} points.`}>
        {yTicks.map((tick, index) => (
          <div className="score-grid-line" style={{ top: `${7 + index * 21}%` }} key={`${tick}-${index}`}>
            <span>{tick}</span>
          </div>
        ))}
        {xTicks.map((tick) => (
          <span className="score-x-tick" style={{ left: `${xPosition(tick - 1)}%` }} key={tick}>{tick}</span>
        ))}
        {series.map((entry, seriesIndex) => {
          const style = { "--series-color": SERIES_COLORS[seriesIndex % SERIES_COLORS.length] } as SeriesStyle;
          return (
            <div className="score-series" style={style} key={entry.key}>
              {entry.points.slice(1).map((point, index) => {
                const previous = entry.points[index];
                const left = xPosition(previous.gameIndex);
                const top = yPosition(previous.score);
                const dx = xPosition(point.gameIndex) - left;
                const dy = yPosition(point.score) - top;
                const scaledDy = dy * PLOT_HEIGHT_RATIO;
                return (
                  <i
                    className="score-segment"
                    style={{
                      left: `${left}%`,
                      top: `${top}%`,
                      width: `${Math.hypot(dx, scaledDy)}%`,
                      transform: `rotate(${Math.atan2(scaledDy, dx)}deg)`,
                    }}
                    key={`${previous.gameIndex}-${point.gameIndex}`}
                    aria-hidden="true"
                  />
                );
              })}
              {entry.points.map((point, pointIndex) => (
                <span
                  className="score-point"
                  style={{ left: `${xPosition(point.gameIndex)}%`, top: `${yPosition(point.score)}%` }}
                  title={`Game ${point.gameIndex + 1}: ${entry.name} scored ${point.score}`}
                  key={`${point.gameIndex}-${pointIndex}`}
                />
              ))}
            </div>
          );
        })}
      </div>
      <div className="score-series-legend" aria-label="Chart legend">
        {series.map((entry, index) => (
          <span style={{ "--series-color": SERIES_COLORS[index % SERIES_COLORS.length] } as SeriesStyle} key={entry.key}>
            <i aria-hidden="true" />{entry.name}<small>{entry.kind}</small>
          </span>
        ))}
      </div>
      {truncated && <p className="trend-limit-note">Showing the newest 500 retained games.</p>}
      <table className="sr-only">
        <caption>Filtered score trend data</caption>
        <thead><tr><th>Game</th><th>Mode</th><th>Players</th><th>Participant</th><th>Kind</th><th>Score</th></tr></thead>
        <tbody>
          {games.flatMap((game, gameIndex) => game.players.map((player, playerIndex) => (
            <tr key={`${game.gameId}-${playerIndex}`}>
              <td>{gameIndex + 1}</td><td>{game.mode}</td><td>{game.playerCount}</td>
              <td>{player.name}</td><td>{player.kind}</td><td>{player.score}</td>
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  );
}

function buildSeries(games: HistoryTrendGame[]) {
  const byParticipant = new Map<string, {
    key: string;
    name: string;
    kind: "human" | "bot";
    points: Array<{ gameIndex: number; score: number }>;
  }>();
  games.forEach((game, gameIndex) => {
    for (const player of game.players) {
      const key = `${player.kind}:${player.name.toLocaleLowerCase()}`;
      const entry = byParticipant.get(key) ?? {
        key,
        name: player.name,
        kind: player.kind,
        points: [],
      };
      entry.points.push({ gameIndex, score: player.score });
      byParticipant.set(key, entry);
    }
  });
  return [...byParticipant.values()].sort((left, right) =>
    Number(left.kind === "bot") - Number(right.kind === "bot") || left.name.localeCompare(right.name),
  );
}

function TrendMessage({ title, copy, children }: { title: string; copy: string; children?: React.ReactNode }) {
  return <div className="trend-message"><strong>{title}</strong><p>{copy}</p>{children}</div>;
}
