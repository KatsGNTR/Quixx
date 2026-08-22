# AP-08 — History score trends

## Outcome

The private History page shows how scores develop across completed games and
lets the signed-in owner narrow the chart by participant name, game mode, and
table size.

## Status

- Priority: P1
- State: Complete
- Completed: 2026-08-22
- Refined: 2026-08-22 — player-local continuous game sequences
- Product surface: Authenticated History
- Schema impact: None

## Context

Completed sessions already store a compact `final_stats` summary containing
participant names, kinds, and final scores. The current History page exposes
those results per game but does not make progress across games visible.

The chart remains a private personal analysis surface. It must preserve owner
scoping and must not fetch command streams, snapshots, initial state, latest
state, identity metadata, or credentials.

## Scope

- Add an owner-scoped trend endpoint over completed retained games.
- Select only game ID, mode, completion time, table size, participant name,
  participant kind, and final score from the existing summary data.
- Bound the result to the most recent 500 completed games and report when the
  result is truncated.
- Plot each participant's own chronological completed-game number on the
  x-axis and final score on the y-axis.
- Give every completed game for that participant exactly one adjacent point
  and connect consecutive points into one continuous result line.
- Draw one named series per participant name and kind. Selecting a player name
  shows only that player's series; the all-names view keeps separate lines.
- Provide filters for participant name, all/training/local mode, and all/2/3/4
  players.
- Keep empty, loading, error, and no-filter-match states explicit.
- Provide an accessible textual summary and legend in addition to color.
- Refresh the chart locally after deleting a game.

## Out of scope

- Public statistics, leaderboards, or comparison across accounts.
- Population-calibrated strength claims.
- Per-move score trajectories within one game.
- New personal data or a database migration.
- Unbounded account export through the chart endpoint.

## Acceptance criteria

- Only the authenticated owner's completed games can contribute points.
- The database query does not select states, commands, snapshots, identity
  fields, emails, or tokens.
- Filters can be combined and update the x-axis numbering and plotted series.
- A participant's first matching completed game is point 1, the second is
  point 2, and so on, even when other participants have games in between.
- Every plotted point is a real completed-game score and consecutive points
  for the same participant are connected without gaps in that participant's
  game-number sequence.
- Training games show the human and bot scores from the same filtered games.
- Local games remain available through the mode filter.
- Two-, three-, and four-player filters use total table size.
- Missing participants do not create invented score values.
- The chart remains readable on desktop and collapses safely on narrow screens.
- Keyboard users can operate every filter and access a textual score summary.

## Verification

1. Test owner-scoped trend query mapping, chronological order, 500-game bound,
   and truncation behavior with compact synthetic rows.
2. Test combined name, mode, and table-size filtering with mixed fixtures.
3. Render the History route and assert chart headings, filters, axes, legend,
   and empty-state copy.
4. Confirm deletion removes the matching point without a full page reload.
5. Run the full history, build, render, and documentation verification gates.

## Implementation record

- `/api/history/trends` uses trusted Sites identity, the existing owner bridge,
  and a dedicated rate-limit key.
- Its bounded Neon query expands only `final_stats.players` and returns game
  ID, mode, completion time, table size, participant name/kind, and score for
  the latest 500 completed games.
- `ScoreTrendChart` renders a dependency-free chronological result line per
  participant. Each line numbers only that participant's completed games,
  gives each game one point, and connects adjacent results. Combined name,
  mode, and table-size filters, visible legends, textual context, and a
  screen-reader data table remain available.
- Deleting a selected game removes its trend point from the current page state.
- Query-mapping, truncation, combined-filter, compact-projection, and rendered
  History regressions are automated.

## Risks and mitigations

- **Database egress:** flatten only the required fields and enforce a fixed
  recent-game bound.
- **Misleading connected lines:** number games independently per participant,
  keep visible point markers, and never invent values for games that
  participant did not play.
- **Name collisions:** identify a series by participant kind plus normalized
  display name and label the kind in the legend.
- **Chart-only accessibility:** include semantic filters, a summary, and a
  screen-reader-readable data table.

## Dependencies

- Owner authorization and rate limiting from AP-04.
- Existing completed-session `final_stats` summaries.
- Current responsive History layout.
