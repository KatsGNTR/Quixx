import {
  advanceBots,
  createGame,
  playerScore,
  type BotStrategy,
} from "../lib/qwixx.ts";

interface Totals {
  games: number;
  winPoints: number;
  outrightWins: number;
  ties: number;
  score: number;
  penalties: number;
  locks: number;
}

export interface TournamentResult {
  format: "paired-seed-head-to-head";
  pairs: number;
  games: number;
  baseSeed: number;
  elapsedSeconds: number;
  gamesPerSecond: number;
  averageRounds: number;
  endings: { locks: number; penalties: number };
  strategies: Record<
    BotStrategy,
    | {
        games: number;
        winShare: number;
        winShare95: [number, number];
        outrightWins: number;
        tiedGames: number;
        averageScore: number;
        averagePenalties: number;
        averageLocks: number;
      }
    | undefined
  >;
  pairedScoreDelta: {
    raceMinusV2: number;
    standardError: number;
    confidence95: [number, number];
  };
}

const V2: BotStrategy = "heuristic-v2";
const RACE: BotStrategy = "race-to-lock";

function freshTotals(): Totals {
  return {
    games: 0,
    winPoints: 0,
    outrightWins: 0,
    ties: 0,
    score: 0,
    penalties: 0,
    locks: 0,
  };
}

function seedForPair(baseSeed: number, pair: number): number {
  let seed = (baseSeed + Math.imul(pair + 1, 0x9e3779b9)) >>> 0;
  seed ^= seed >>> 16;
  seed = Math.imul(seed, 0x21f0aaad) >>> 0;
  seed ^= seed >>> 15;
  return seed || 1;
}

function summarize(totals: Totals) {
  const winShare = totals.winPoints / totals.games;
  const margin = 1.96 * Math.sqrt((winShare * (1 - winShare)) / totals.games);
  return {
    games: totals.games,
    winShare,
    winShare95: [Math.max(0, winShare - margin), Math.min(1, winShare + margin)] as [
      number,
      number,
    ],
    outrightWins: totals.outrightWins,
    tiedGames: totals.ties,
    averageScore: totals.score / totals.games,
    averagePenalties: totals.penalties / totals.games,
    averageLocks: totals.locks / totals.games,
  };
}

export function runPairedTournament(
  pairs = 10_000,
  baseSeed = 0x51a7e,
): TournamentResult {
  const totals: Record<typeof V2 | typeof RACE, Totals> = {
    [V2]: freshTotals(),
    [RACE]: freshTotals(),
  };
  const pairedDeltas: number[] = [];
  let totalRounds = 0;
  let lockEndings = 0;
  let penaltyEndings = 0;
  const started = performance.now();

  for (let pair = 0; pair < pairs; pair += 1) {
    const seed = seedForPair(baseSeed, pair);
    let pairedDelta = 0;

    for (let swap = 0; swap < 2; swap += 1) {
      const strategies: [BotStrategy, BotStrategy] = swap === 0
        ? [V2, RACE]
        : [RACE, V2];
      const state = advanceBots(
        createGame({
          humanCount: 0,
          botCount: 2,
          difficulty: "expert",
          botStrategies: strategies,
          seed,
        }),
      );
      if (state.phase !== "gameover") {
        throw new Error(`Simulation guard exhausted for seed ${seed}`);
      }

      const scores = state.players.map(playerScore);
      const highest = Math.max(...scores);
      const winnerCount = scores.filter((score) => score === highest).length;
      totalRounds += state.round;
      if (state.lockedRows.length >= 2) lockEndings += 1;
      else penaltyEndings += 1;

      for (let seat = 0; seat < strategies.length; seat += 1) {
        const strategy = strategies[seat] as typeof V2 | typeof RACE;
        const player = state.players[seat];
        const strategyTotals = totals[strategy];
        strategyTotals.games += 1;
        strategyTotals.score += scores[seat];
        strategyTotals.penalties += player.penalties;
        strategyTotals.locks += Object.values(player.rows).filter(
          (row) => row.lockMarked,
        ).length;
        if (scores[seat] === highest) {
          strategyTotals.winPoints += 1 / winnerCount;
          if (winnerCount === 1) strategyTotals.outrightWins += 1;
          else strategyTotals.ties += 1;
        }
      }

      const raceSeat = strategies.indexOf(RACE);
      const v2Seat = strategies.indexOf(V2);
      pairedDelta += scores[raceSeat] - scores[v2Seat];
    }
    pairedDeltas.push(pairedDelta / 2);
  }

  const elapsedSeconds = (performance.now() - started) / 1_000;
  const games = pairs * 2;
  const meanDelta = pairedDeltas.reduce((sum, value) => sum + value, 0) / pairs;
  const deltaVariance = pairedDeltas.reduce(
    (sum, value) => sum + (value - meanDelta) ** 2,
    0,
  ) / Math.max(1, pairs - 1);
  const deltaStandardError = Math.sqrt(deltaVariance / pairs);
  const deltaMargin = 1.96 * deltaStandardError;

  return {
    format: "paired-seed-head-to-head",
    pairs,
    games,
    baseSeed: baseSeed >>> 0,
    elapsedSeconds,
    gamesPerSecond: games / elapsedSeconds,
    averageRounds: totalRounds / games,
    endings: { locks: lockEndings, penalties: penaltyEndings },
    strategies: {
      "heuristic-v1": undefined,
      [V2]: summarize(totals[V2]),
      [RACE]: summarize(totals[RACE]),
    },
    pairedScoreDelta: {
      raceMinusV2: meanDelta,
      standardError: deltaStandardError,
      confidence95: [meanDelta - deltaMargin, meanDelta + deltaMargin],
    },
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

function printHumanReport(result: TournamentResult): void {
  const v2 = result.strategies[V2]!;
  const race = result.strategies[RACE]!;
  console.log(
    `Paired-seed tournament: ${result.pairs.toLocaleString()} seed pairs / ` +
      `${result.games.toLocaleString()} games`,
  );
  console.table([
    {
      strategy: "Heuristic V2",
      "win share": percent(v2.winShare),
      "avg score": v2.averageScore.toFixed(2),
      "avg penalties": v2.averagePenalties.toFixed(2),
      "avg locks": v2.averageLocks.toFixed(2),
    },
    {
      strategy: "Race to Lock",
      "win share": percent(race.winShare),
      "avg score": race.averageScore.toFixed(2),
      "avg penalties": race.averagePenalties.toFixed(2),
      "avg locks": race.averageLocks.toFixed(2),
    },
  ]);
  console.log(
    `Race − V2 paired score delta: ${result.pairedScoreDelta.raceMinusV2.toFixed(2)} ` +
      `(95% CI ${result.pairedScoreDelta.confidence95[0].toFixed(2)} to ` +
      `${result.pairedScoreDelta.confidence95[1].toFixed(2)})`,
  );
  console.log(
    `Average rounds: ${result.averageRounds.toFixed(2)}; ` +
      `lock endings: ${percent(result.endings.locks / result.games)}; ` +
      `${result.gamesPerSecond.toFixed(0)} games/s`,
  );
}

if (process.argv[1]?.endsWith("benchmark-bots.ts")) {
  const pairs = argumentNumber("pairs", 10_000);
  const seed = argumentNumber("seed", 0x51a7e);
  const result = runPairedTournament(pairs, seed);
  if (process.argv.includes("--json")) console.log(JSON.stringify(result, null, 2));
  else printHumanReport(result);
}
