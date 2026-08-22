# AP-09 — Random starting seat

## Outcome

Trainer and local games choose the first active seat randomly when the player
starts the match, so the human does not always roll first and each local seat
has the same opportunity to open the game.

## Status

- Priority: P1
- State: Complete
- Completed: 2026-08-22
- Product surface: Trainer and local-table setup
- Schema impact: None

## Context

The engine currently constructs players in a stable order and always assigns
seat zero as the first active player. Stable construction is valuable for
tests, simulations, and replay, while the live product needs varied starting
positions.

Random selection therefore belongs in an explicit game-creation option. Once
selected, the resulting `activeIndex` and RNG state remain deterministic and
serializable.

## Scope

- Add an opt-in deterministic start-seat draw to game creation.
- Consume the supplied game seed for the draw so a recorded initial state is
  sufficient for exact replay.
- Generate a fresh browser seed for each match started from setup.
- Apply the draw to live trainer games and human local games only.
- Keep test fixtures, simulations, and callers that omit the option on the
  stable seat-zero default.
- Keep the trainer setup action labelled `Start game`; the draw happens after
  that action.
- If a bot opens a trainer game, record and persist all resulting bot commands
  from the true initial state before the human's first decision.
- In local games, show the existing active-player transition for the randomly
  chosen first roller.

## Out of scope

- Reordering score sheets or changing seat ownership after setup.
- Re-randomizing after the match begins.
- Randomizing replay, simulation, or benchmark fixtures implicitly.
- Changing dice probabilities or bot behavior.

## Acceptance criteria

- A seeded opt-in game produces the same starting seat and RNG state every
  time.
- Seeded fixtures without the option still start at seat zero.
- Live two-, three-, and four-player games can start from every valid seat over
  an appropriate seeded test set.
- A trainer can begin with a bot, and its opening commands are retained in
  ordered persistence.
- The human seat, Seat Shadow, score sheets, and player names remain stable;
  only the first active index changes.
- The setup button says `Start game` for training and the random decision occurs
  only after it is activated.

## Verification

1. Unit-test deterministic selection, stable opt-out behavior, valid index
   bounds, and coverage of every seat.
2. Test a bot-first trainer opening with a trace beginning at the true initial
   state.
3. Test local two-, three-, and four-player setup states.
4. Run replay, persistence, bot benchmark regression, build, and render checks.

## Implementation record

- `GameConfig.randomizeStart` is opt-in and consumes two deterministic seeded
  RNG draws before the first dice roll.
- Callers that omit the option preserve seat zero and the original seed,
  protecting tests, simulations, benchmarks, and historical behavior.
- Live setup generates a fresh cryptographic browser seed and opens before the
  first playable match; its action is consistently labelled `Start game`.
- The history recorder is created from the true initial state before opening
  bot commands advance, so bot-first games retain their complete trace.
- Seeded regressions cover repeatability, every seat at two-to-four-player
  tables, opt-out compatibility, and a bot-first trainer opening.

## Risks and mitigations

- **Replay drift:** persist the chosen `activeIndex` in the initial state and
  never redraw during replay.
- **Lost bot opening:** create the recorder before advancing an opening bot.
- **Biased selection:** map a full unsigned 32-bit deterministic draw across
  the actual player count rather than using a six-sided die.
- **Benchmark drift:** keep random start opt-in and preserve existing benchmark
  seat-balancing code.

## Dependencies

- Deterministic seeded RNG in `lib/qwixx.ts`.
- Ordered first-command persistence from AP-03.
- Trainer Seat Shadow from `training-signal-v4`.
