# UI and interaction contract

## Product modes

### Browser mode

The standard application shell serves the trainer and non-full-screen local
game. It currently contains:

- a top action bar;
- a compact game-history save indicator in that action bar;
- the viewed player's full score sheet;
- the six-dice area inside the score-sheet card;
- action, player overview, strength estimate, and recent-log cards;
- end-game, rules, and new-game dialogs.

Trainer setup offers one human against one, two, or three bots. Bot count and
agent strength are independent controls, and every selected trainer composition
must remain persistable and visible in history metadata. The initial setup is
required before the first playable match. Its `Start game` action draws a fresh
seeded first active seat; a bot may therefore open the trainer game.

## Training signal

- The live analysis is `training-signal-v4`, not an Elo or population rating.
- In trainer games, run an Expert Race-to-Lock Seat Shadow on the exact live
  game timeline. It receives the same dice, opponent actions, shared locks,
  active-seat opportunities, and game end while keeping a private score sheet.
- Never re-simulate opponent decisions or let a shadow mark, lock, penalty, or
  terminal condition change the live table.
- Divide the viewed human's current score by the Seat Shadow's current score.
  Do not cap the percentage at 100%; show the signed point difference alongside
  the percentage and both underlying point values.
- Freeze a Seat Shadow that reaches its own terminal condition first;
  otherwise finalize it with the live game.
- When there is no trainer shadow or its score is not positive, show
  a neutral unavailable/collecting state instead of inventing a denominator.
- Use Race-to-Lock for the separate last-decision review as well.
- Keep the provisional and signal-version labels visible.
- `human-strength-v1-candidate` remains offline and must not replace the live
  signal until the AP-05 data and evaluation gates pass.

### iPad table mode

The dedicated full-screen table is for two to four local human players. It
uses fixed seat-facing score sheets around a shared central dice hub.

The iPad layout is an accepted product surface. Desktop browser layout work
must not alter its geometry, rotations, central hub size, or interaction model
unless the user explicitly expands scope.

The central hub may show the same compact save state without changing its
accepted dimensions or dice geometry.

Local setup also draws the first roller after `Start game`. Player order and
physical score-sheet placement do not move when the active index changes.

## Automatic action feedback

- When a pending human phase has no legal mark, record the existing `pass`
  command automatically instead of requiring a redundant button click.
- Resolve simultaneous unavailable white actions independently even when
  another human still has a legal choice.
- Show a 1.6-second red `Skipped` transition when no penalty is applied.
- Show a 1.6-second red `Wasted` transition when an automatic colored pass
  applies the active player's standard no-mark Fehlwurf.
- Keep both overlays non-interactive, announce them through a polite live
  region, and preserve the global reduced-motion behavior.
- Serialize automatic-turn, active-player, and winner overlays. A pending turn
  notice finishes first; the next full-screen transition mounts only afterward
  and therefore starts its animation from the beginning.
- Never choose automatically when at least one legal mark exists.

## Save-state communication

- Before the first command, explain that history starts with the first move.
- Show saving and saved states without blocking game controls.
- Show retrying for transient failures and `Save delayed` after repeated
  failures while bounded retries continue.
- Retry pending writes immediately when the browser comes back online or the
  page becomes visible; a successful retry must restore the saved state.
- Starting a new game resets the visible indicator for the new session while
  the previous recorder finishes all pending batches in the background.
- Never expose credentials, response bodies, status codes, or database detail.
- Use text plus color so the state remains understandable without color alone.

## Account history and replay

The `/history` surface is a separate signed-in archive rather than another
in-game support card. It uses a compact game list alongside detail-on-demand so
the browser does not download command or state payloads before a game is
opened.

- Provide explicit loading, empty, error, and older-page states.
- Show local/training mode, completion time, player mix, winner, round count,
  and move count without exposing account identity.
- State that local table games belong to the signed-in host and anonymous games
  are not included.
- Keep replay controls keyboard reachable: start, previous, play/pause, next,
  end, and a sequence slider.
- Allow switching between every player's score sheet at the selected move.
- Show unsupported or corrupt replay versions as a visible compatibility error.
- Present versioned JSON export and permanent deletion as game-scoped actions;
  deletion requires confirmation.
- Place the private score-trend chart before the archive/detail grid. Give each
  participant a chronological score series: their first matching completed
  game is point 1, their second is point 2, and every later game adds exactly
  one point. Plot observed scores as unconnected dots and show a straight
  least-squares regression line when at least two games exist. Selecting a name
  shows only that player's series; retain trainer/local and table-size filters.
- For a selected player, show average score, regression slope, actual and
  neutral expected win rate, and actual and neutral expected average rank.
  Explain that neutral expectation comes only from table size, tied wins are
  split, tied ranks use average positions, and lower rank is better.
- Limit trends to the newest 500 retained completed games and state when the
  result is truncated. Provide loading, error, empty, and no-filter-match states
  plus a textual range/count summary, legend, and screen-reader data table.

The history layout may collapse to a single column on narrow screens. Its
responsive rules are independent of the accepted full-screen iPad table
geometry.

## Shared interaction invariants

- Legal moves come from `lib/qwixx.ts`.
- UI code must not reproduce or override rules.
- White actions remain independently resolvable for each human.
- The active player's colored action remains distinct from the simultaneous
  white phase.
- Marked, skipped, locked, current, future, and disabled cells remain visually
  distinguishable.
- Controls remain keyboard reachable with visible focus.
- Touch targets remain usable on tablets and small screens.
- Reduced-motion preferences remain respected.
- Score, penalty, lock, and active-player information remain readable without
  relying on color alone.

## Browser desktop layout

AP-01 replaced the former four-card vertical rail on 2026-08-01. The desktop
workspace now uses a dominant score-sheet column plus a compact right rail for:

1. current action;
2. player overview.

Strength estimate and recent game log occupy a two-column secondary row below
the main workspace. Medium widths place the four support cards in two columns,
and mobile uses one column. The sticky action behavior is limited to large,
tall viewports so it does not obscure content on shorter screens.

## Desktop layout contract

For large browser viewports:

```text
┌──────────────────────── Score sheet ───────────────────┬──── Action ────┐
│                                                        ├──── Players ───┤
│                                                        │                 │
└────────────────────────────────────────────────────────┴─────────────────┘
┌──────────────── Strength / feedback ───────────────────┬── Game log ────┐
└────────────────────────────────────────────────────────┴─────────────────┘
```

- Keep the score sheet as the dominant surface.
- Keep only current action and player context in the right rail.
- Move strength feedback and recent activity into a compact secondary row.
- Allow the current-action card to remain visible while the score sheet
  scrolls when this does not obscure content.
- Keep long names and localized copy contained within their cards.

Target responsive behavior:

| Width | Layout |
| --- | --- |
| Large desktop | Score sheet plus compact right rail; two secondary cards below |
| Medium/tablet browser | Score sheet followed by a two-by-two support-card grid |
| Mobile | Single column with action before secondary information |
| iPad table mode | Existing full-screen seat layout, unchanged |

Exact breakpoints should be chosen from content fit rather than device names.
The current 1100-pixel and 720-pixel breakpoints are starting evidence, not
immutable values.

The action bar may use a clean second row between 721 and 900 pixels. At mobile
widths it keeps save health, History, and New game visible; lower-priority mode
and Rules controls may be hidden. The bar must not introduce horizontal page
overflow when the local-game iPad control is also present.

## Visual hierarchy

Priority order in an active game:

1. current legal action;
2. score sheet and dice;
3. active player and opponent state;
4. strength feedback;
5. recent activity and explanatory detail.

The UI should not make provisional strength feedback visually more important
than the current game action.

## QA matrix

Desktop layout regressions must verify:

- at least 1440×900, 1280×720, and a medium browser width;
- no horizontal page overflow;
- all 12 row cells remain usable;
- action controls remain visible and unique;
- keyboard focus order matches visual order;
- long player names and localized copy do not break cards;
- gameover overlay and new-game/rules dialogs remain usable;
- reduced-motion behavior;
- mobile fallback;
- unchanged iPad mode for two, three, and four players in both orientations.

Implementation scope and acceptance criteria are defined in
[`ap/AP-01-desktop-layout.md`](ap/AP-01-desktop-layout.md).
