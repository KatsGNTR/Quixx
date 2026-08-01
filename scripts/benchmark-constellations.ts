import {
  advanceBots,
  createGame,
  playerScore,
  type BotStrategy,
  type GameState,
} from "../lib/qwixx.ts";

const V2: BotStrategy = "heuristic-v2";
const RACE: BotStrategy = "race-to-lock";

interface PolicyTotals {
  exposures: number;
  winPoints: number;
  score: number;
  penalties: number;
  locks: number;
}

interface PolicySummary {
  exposures: number;
  winShare: number;
  averageScore: number;
  averagePenalties: number;
  averageLocks: number;
}

export interface ConstellationResult {
  players: number;
  racePlayers: number;
  v2Players: number;
  label: string;
  comparisonMetric: "paired-score-wins" | "per-seat-game-wins";
  games: number;
  simulations: number;
  race: PolicySummary;
  v2: PolicySummary;
  raceMinusV2Score: {
    mean: number;
    standardError: number;
    confidence95: [number, number];
  };
  averageRounds: number;
  lockEndingRate: number;
}

export interface ConstellationBenchmark {
  format: "v2-vs-race-all-constellations";
  gamesPerConstellation: number;
  baseSeed: number;
  constellations: number;
  simulations: number;
  elapsedSeconds: number;
  simulationsPerSecond: number;
  results: ConstellationResult[];
}

function freshTotals(): PolicyTotals {
  return { exposures: 0, winPoints: 0, score: 0, penalties: 0, locks: 0 };
}

function mixedSeed(baseSeed: number, scenario: number, game: number): number {
  let value = (
    baseSeed +
    Math.imul(scenario + 1, 0x85ebca6b) +
    Math.imul(game + 1, 0x9e3779b9)
  ) >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x21f0aaad) >>> 0;
  value ^= value >>> 15;
  return (value >>> 0) || 1;
}

function combinations(size: number, count: number): number[][] {
  const result: number[][] = [];
  function visit(next: number, chosen: number[]): void {
    if (chosen.length === count) {
      result.push([...chosen]);
      return;
    }
    for (let index = next; index < size; index += 1) {
      chosen.push(index);
      visit(index + 1, chosen);
      chosen.pop();
    }
  }
  visit(0, []);
  return result;
}

export function seatBalancedStrategies(
  players: number,
  racePlayers: number,
  game: number,
): BotStrategy[] {
  const patterns = combinations(players, racePlayers);
  const raceSeats = new Set(patterns[game % patterns.length]);
  return Array.from({ length: players }, (_, seat) =>
    raceSeats.has(seat) ? RACE : V2,
  );
}

function rowLocks(state: GameState, seat: number): number {
  return Object.values(state.players[seat].rows).filter((row) => row.lockMarked).length;
}

function addPlayerResult(
  totals: PolicyTotals,
  state: GameState,
  seat: number,
  winPoints: number,
): void {
  totals.exposures += 1;
  totals.winPoints += winPoints;
  totals.score += playerScore(state.players[seat]);
  totals.penalties += state.players[seat].penalties;
  totals.locks += rowLocks(state, seat);
}

function summarize(totals: PolicyTotals): PolicySummary {
  return {
    exposures: totals.exposures,
    winShare: totals.winPoints / totals.exposures,
    averageScore: totals.score / totals.exposures,
    averagePenalties: totals.penalties / totals.exposures,
    averageLocks: totals.locks / totals.exposures,
  };
}

function summarizeDeltas(values: number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce(
    (sum, value) => sum + (value - mean) ** 2,
    0,
  ) / Math.max(1, values.length - 1);
  const standardError = Math.sqrt(variance / values.length);
  const margin = 1.96 * standardError;
  return {
    mean,
    standardError,
    confidence95: [mean - margin, mean + margin] as [number, number],
  };
}

function runSoloComparison(
  games: number,
  baseSeed: number,
): ConstellationResult {
  const race = freshTotals();
  const v2 = freshTotals();
  const scoreDeltas: number[] = [];
  let totalRounds = 0;
  let lockEndings = 0;

  for (let game = 0; game < games; game += 1) {
    const seed = mixedSeed(baseSeed, 0, game);
    const states = [V2, RACE].map((strategy) => {
      const state = advanceBots(
        createGame({
          humanCount: 0,
          botCount: 1,
          difficulty: "expert",
          botStrategies: [strategy],
          seed,
        }),
      );
      if (state.phase !== "gameover") {
        throw new Error(`Simulation guard exhausted for solo seed ${seed}`);
      }
      totalRounds += state.round;
      if (state.lockedRows.length >= 2) lockEndings += 1;
      return state;
    });

    const v2Score = playerScore(states[0].players[0]);
    const raceScore = playerScore(states[1].players[0]);
    const raceWinPoints = raceScore > v2Score ? 1 : raceScore === v2Score ? 0.5 : 0;
    addPlayerResult(v2, states[0], 0, 1 - raceWinPoints);
    addPlayerResult(race, states[1], 0, raceWinPoints);
    scoreDeltas.push(raceScore - v2Score);
  }

  return {
    players: 1,
    racePlayers: 1,
    v2Players: 1,
    label: "Solo: Race vs V2 on matched seeds",
    comparisonMetric: "paired-score-wins",
    games,
    simulations: games * 2,
    race: summarize(race),
    v2: summarize(v2),
    raceMinusV2Score: summarizeDeltas(scoreDeltas),
    averageRounds: totalRounds / (games * 2),
    lockEndingRate: lockEndings / (games * 2),
  };
}

function runMixedConstellation(
  players: number,
  racePlayers: number,
  games: number,
  baseSeed: number,
  scenario: number,
): ConstellationResult {
  const race = freshTotals();
  const v2 = freshTotals();
  const scoreDeltas: number[] = [];
  let totalRounds = 0;
  let lockEndings = 0;

  for (let game = 0; game < games; game += 1) {
    const strategies = seatBalancedStrategies(players, racePlayers, game);
    const seed = mixedSeed(baseSeed, scenario, game);
    const state = advanceBots(
      createGame({
        humanCount: 0,
        botCount: players,
        difficulty: "expert",
        botStrategies: strategies,
        seed,
      }),
    );
    if (state.phase !== "gameover") {
      throw new Error(`Simulation guard exhausted for ${players}P seed ${seed}`);
    }

    const scores = state.players.map(playerScore);
    const highest = Math.max(...scores);
    const winners = scores.filter((score) => score === highest).length;
    const raceScores: number[] = [];
    const v2Scores: number[] = [];
    totalRounds += state.round;
    if (state.lockedRows.length >= 2) lockEndings += 1;

    for (let seat = 0; seat < players; seat += 1) {
      const winPoints = scores[seat] === highest ? 1 / winners : 0;
      if (strategies[seat] === RACE) {
        addPlayerResult(race, state, seat, winPoints);
        raceScores.push(scores[seat]);
      } else {
        addPlayerResult(v2, state, seat, winPoints);
        v2Scores.push(scores[seat]);
      }
    }

    const raceMean = raceScores.reduce((sum, value) => sum + value, 0) / raceScores.length;
    const v2Mean = v2Scores.reduce((sum, value) => sum + value, 0) / v2Scores.length;
    scoreDeltas.push(raceMean - v2Mean);
  }

  return {
    players,
    racePlayers,
    v2Players: players - racePlayers,
    label: `${players}P: ${racePlayers} Race / ${players - racePlayers} V2`,
    comparisonMetric: "per-seat-game-wins",
    games,
    simulations: games,
    race: summarize(race),
    v2: summarize(v2),
    raceMinusV2Score: summarizeDeltas(scoreDeltas),
    averageRounds: totalRounds / games,
    lockEndingRate: lockEndings / games,
  };
}

export function runConstellationBenchmark(
  gamesPerConstellation = 2_000,
  baseSeed = 0xc01157,
): ConstellationBenchmark {
  const started = performance.now();
  const results: ConstellationResult[] = [
    runSoloComparison(gamesPerConstellation, baseSeed),
  ];
  let scenario = 1;
  for (let players = 2; players <= 4; players += 1) {
    for (let racePlayers = 1; racePlayers < players; racePlayers += 1) {
      results.push(
        runMixedConstellation(
          players,
          racePlayers,
          gamesPerConstellation,
          baseSeed,
          scenario,
        ),
      );
      scenario += 1;
    }
  }
  const elapsedSeconds = (performance.now() - started) / 1_000;
  const simulations = results.reduce((sum, result) => sum + result.simulations, 0);
  return {
    format: "v2-vs-race-all-constellations",
    gamesPerConstellation,
    baseSeed: baseSeed >>> 0,
    constellations: results.length,
    simulations,
    elapsedSeconds,
    simulationsPerSecond: simulations / elapsedSeconds,
    results,
  };
}

function argumentNumber(name: string, fallback: number): number {
  const equals = process.argv.find((argument) => argument.startsWith(`--${name}=`));
  const separatedIndex = process.argv.indexOf(`--${name}`);
  const raw = equals?.slice(name.length + 3) ??
    (separatedIndex >= 0 ? process.argv[separatedIndex + 1] : undefined);
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`--${name} must be a positive number`);
  }
  return Math.floor(value);
}

function percent(value: number): string {
  return `${(value * 100).toFixed(2)}%`;
}

function printHumanReport(benchmark: ConstellationBenchmark): void {
  console.log(
    `${benchmark.gamesPerConstellation.toLocaleString()} games per constellation; ` +
      `${benchmark.simulations.toLocaleString()} total simulations`,
  );
  console.table(
    benchmark.results.map((result) => ({
      constellation: result.label,
      metric: result.comparisonMetric === "paired-score-wins" ? "paired wins" : "win/seat",
      "Race win": percent(result.race.winShare),
      "V2 win": percent(result.v2.winShare),
      "Race score": result.race.averageScore.toFixed(2),
      "V2 score": result.v2.averageScore.toFixed(2),
      "Race−V2": result.raceMinusV2Score.mean.toFixed(2),
      "95% CI": `${result.raceMinusV2Score.confidence95[0].toFixed(2)}…${result.raceMinusV2Score.confidence95[1].toFixed(2)}`,
      "R/V penalties": `${result.race.averagePenalties.toFixed(2)}/${result.v2.averagePenalties.toFixed(2)}`,
    })),
  );
  console.log(
    `${benchmark.simulationsPerSecond.toFixed(0)} simulations/s in ` +
      `${benchmark.elapsedSeconds.toFixed(2)}s`,
  );
}

if (process.argv[1]?.endsWith("benchmark-constellations.ts")) {
  const games = argumentNumber("games", 2_000);
  const seed = argumentNumber("seed", 0xc01157);
  const benchmark = runConstellationBenchmark(games, seed);
  if (process.argv.includes("--json")) console.log(JSON.stringify(benchmark, null, 2));
  else printHumanReport(benchmark);
}
