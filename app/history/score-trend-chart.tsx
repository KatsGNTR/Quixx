"use client";

import { type CSSProperties, useMemo, useState } from "react";
import {
  buildHistoryTrendSeries,
  calculateHistoryTrendMetrics,
  filterHistoryTrendGames,
  fitHistoryTrendRegression,
  type HistoryTrendGame,
  type HistoryTrendMetrics,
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
const PLOT_WIDTH = 1_200;
const PLOT_HEIGHT = 500;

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
  const selectedMetrics = useMemo(
    () => playerName === "all"
      ? null
      : calculateHistoryTrendMetrics(filteredGames, playerName),
    [filteredGames, playerName],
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

      <p className="trend-explainer">
        Dots are completed-game scores; each straight line is the least-squares trend. Select a player to see averages, win rate, and rank.
      </p>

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
      {status === "ready" && selectedMetrics && playerName !== "all" && (
        <TrendMetrics playerName={playerName} metrics={selectedMetrics} />
      )}
      {status === "ready" && filteredGames.length > 0 && (
        <ScorePlot
          games={filteredGames}
          selectedPlayerName={playerName === "all" ? null : playerName}
          truncated={data?.truncated === true}
        />
      )}
    </section>
  );
}

function ScorePlot({
  games,
  selectedPlayerName,
  truncated,
}: {
  games: HistoryTrendGame[];
  selectedPlayerName: string | null;
  truncated: boolean;
}) {
  const series = buildHistoryTrendSeries(games, selectedPlayerName);
  const plottedSeries = series.map((entry) => ({
    entry,
    regression: fitHistoryTrendRegression(entry.points),
  }));
  const scores = plottedSeries.flatMap(({ entry, regression }) => [
    ...entry.points.map((point) => point.score),
    ...(regression ? [regression.startScore, regression.endScore] : []),
  ]);
  const maxGameCount = Math.max(...series.map((entry) => entry.points.length));
  if (series.length === 0 || scores.length === 0 || maxGameCount < 1) return null;
  const yMin = Math.floor(Math.min(0, ...scores) / 10) * 10;
  let yMax = Math.ceil(Math.max(10, ...scores) / 10) * 10;
  if (yMin === yMax) yMax = yMin + 10;
  const yTicks = Array.from({ length: 5 }, (_, index) =>
    Math.round(yMax - (index / 4) * (yMax - yMin)),
  );
  const xTicks = [...new Set([1, Math.ceil(maxGameCount / 2), maxGameCount])];
  const xPosition = (gameNumber: number) => maxGameCount === 1
    ? 50
    : 7 + ((gameNumber - 1) / (maxGameCount - 1)) * 90;
  const yPosition = (score: number) => 7 + ((yMax - score) / (yMax - yMin)) * 84;
  const svgX = (gameNumber: number) => xPosition(gameNumber) * (PLOT_WIDTH / 100);
  const svgY = (score: number) => yPosition(score) * (PLOT_HEIGHT / 100);

  return (
    <div className="score-plot-wrap">
      <div className="score-plot-summary">
        <span>Completed game number per player →</span>
        <strong>{yMin} to {yMax} points</strong>
      </div>
      <div className="score-plot" role="img" aria-label={`${series.length} player score series, with one dot per completed game and a least-squares regression line when at least two games are available.`}>
        {yTicks.map((tick, index) => (
          <div className="score-grid-line" style={{ top: `${7 + index * 21}%` }} key={`${tick}-${index}`}>
            <span>{tick}</span>
          </div>
        ))}
        {xTicks.map((tick) => (
          <span className="score-x-tick" style={{ left: `${xPosition(tick)}%` }} key={tick}>{tick}</span>
        ))}
        {plottedSeries.map(({ entry, regression }, seriesIndex) => {
          const style = { "--series-color": SERIES_COLORS[seriesIndex % SERIES_COLORS.length] } as SeriesStyle;
          return (
            <svg
              className="score-series"
              viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
              preserveAspectRatio="none"
              style={style}
              key={entry.key}
              aria-hidden="true"
            >
              {regression && (
                <line
                  className="score-regression-line"
                  x1={svgX(1)}
                  y1={svgY(regression.startScore)}
                  x2={svgX(entry.points.length)}
                  y2={svgY(regression.endScore)}
                />
              )}
              {entry.points.map((point, pointIndex) => (
                <circle
                  className="score-point"
                  cx={svgX(point.gameNumber)}
                  cy={svgY(point.score)}
                  r="7"
                  key={`${point.gameId}-${pointIndex}`}
                >
                  <title>{`${entry.name}, completed game ${point.gameNumber}: ${point.score} points`}</title>
                </circle>
              ))}
            </svg>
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
        <thead><tr><th>Participant</th><th>Completed game</th><th>Mode</th><th>Players</th><th>Kind</th><th>Score</th></tr></thead>
        <tbody>
          {series.flatMap((entry) => entry.points.map((point) => (
            <tr key={`${entry.key}-${point.gameId}`}>
              <td>{entry.name}</td><td>{point.gameNumber}</td><td>{point.mode}</td><td>{point.playerCount}</td>
              <td>{entry.kind}</td><td>{point.score}</td>
            </tr>
          )))}
        </tbody>
      </table>
    </div>
  );
}

function TrendMetrics({
  playerName,
  metrics,
}: {
  playerName: string;
  metrics: HistoryTrendMetrics;
}) {
  const trend = metrics.scoreSlope;
  const trendCopy = trend === null
    ? "Need 2 games"
    : `${trend >= 0 ? "+" : ""}${trend.toFixed(1)} pts / game`;

  return (
    <div className="trend-metrics-wrap" aria-label={`${playerName} performance summary`}>
      <div className="trend-metrics">
        <MetricCard label="Average score" value={metrics.averageScore.toFixed(1)} detail={`${metrics.gameCount} completed games`} />
        <MetricCard
          label="Win rate"
          value={formatPercent(metrics.actualWinRate)}
          detail={`Expected ${formatPercent(metrics.expectedWinRate)}`}
        />
        <MetricCard
          label="Average rank"
          value={metrics.averageRank.toFixed(2)}
          detail={`Expected ${metrics.expectedRank.toFixed(2)} · lower is better`}
        />
        <MetricCard
          label="Score trend"
          value={trendCopy}
          detail="Linear regression slope"
          tone={trend === null ? "neutral" : trend >= 0 ? "positive" : "negative"}
        />
      </div>
      <p>
        Expected values use an equal-chance baseline for each table size. Tied wins are split; tied ranks use average positions.
      </p>
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail,
  tone = "neutral",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "neutral" | "positive" | "negative";
}) {
  return (
    <article className={`trend-metric ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function TrendMessage({ title, copy, children }: { title: string; copy: string; children?: React.ReactNode }) {
  return <div className="trend-message"><strong>{title}</strong><p>{copy}</p>{children}</div>;
}
