# AP-01 — Desktop browser layout

## Outcome

Shorten and clarify the browser-mode page by keeping the score sheet dominant,
retaining only immediate action and player context in the right rail, and
moving strength feedback and recent activity into a compact secondary row.

## Status

- Priority: P0
- State: Complete
- Completed: 2026-08-01
- Product surface: Browser trainer and non-full-screen local game
- Explicit exclusion: Dedicated iPad table mode

## Context

Before this package, the desktop workspace used `grid-template-columns:
minmax(0, 1fr) 360px`. Its side panel contained four vertically stacked cards:
action, players, strength, and activity. The side rail often extended well
below the score sheet.

The current score sheet, dice presentation, game rules, visual contrast, and
iPad table have already been accepted. This package changes hierarchy and
responsive composition, not the game.

## Scope

### Large desktop

- Keep the score sheet in the primary column.
- Keep action and player overview in the right rail.
- Place strength and recent activity in a two-column secondary row spanning the
  available workspace.
- Evaluate a sticky action card with a safe top offset.
- Reduce always-visible explanatory copy where a disclosure can preserve it.

### Medium browser widths

- Place the score sheet first.
- Use a two-by-two support-card grid after it.
- Keep action before players, strength, and activity in DOM and focus order.

### Mobile

- Preserve a single-column layout.
- Keep the current action before secondary information.
- Preserve horizontal score-row usability and touch targets.

### Accessibility and resilience

- Preserve semantic section labels and logical heading order.
- Keep keyboard focus order aligned with visual order.
- Preserve visible focus and reduced-motion handling.
- Handle long player names and longer localized strings.

## Out of scope

- Qwixx rules or engine changes.
- Changes to bot behavior or strength calculations.
- Database or history changes.
- Redesign of score-sheet cells or dice.
- Geometry changes to the iPad table.
- New visual brand, illustration system, or animation language.

## Implementation record

1. `app/game-client.tsx` separates action and players from the secondary
   analysis and activity panel without duplicating components.
2. `app/globals.css` defines explicit desktop grid areas, a compact right rail,
   a two-column secondary row, and medium and mobile fallbacks.
3. The action card is sticky only on large viewports with at least 760 pixels of
   height, avoiding obstruction on short screens.
4. Long player names truncate safely, support cards accept long copy, and the
   medium layout omits decorative mini rows to stay compact.
5. The dedicated iPad render branch and its geometry remain unchanged.
6. Rendered-HTML coverage asserts the semantic card order.

## Acceptance criteria

- At 1440×900 and 1280×720, strength and activity do not form a long vertical
  continuation of the right rail.
- The score sheet remains the largest and most prominent surface.
- Action and player state remain visible beside the sheet on large desktop.
- Medium widths show a stable two-column support grid without overflow.
- Mobile remains usable in one column.
- All score cells and dice remain usable.
- Keyboard focus follows the DOM and visual reading order: score controls,
  action, players, strength, then activity.
- Long names and translated copy do not overlap or clip controls.
- Two-, three-, and four-player iPad layouts are visually unchanged.
- No engine, persistence, or benchmark behavior changes.

## Verification

- `npm test` passes, including engine tests, production build, artifact checks,
  and rendered-HTML structure coverage.
- `git diff --check` passes.
- Browser QA passed at 1440×900, 1280×720, 960×1000, and 390×844 with no
  horizontal page overflow.
- Keyboard QA reached `Rules`, `New game`, and `Roll dice` in order with a
  visible solid focus outline.
- The existing `prefers-reduced-motion` rule remains active.
- Two-, three-, and four-player iPad layouts fit without page overflow at
  1180×820 and 820×1180; all sheets and the shared hub remain within the
  viewport.

## Risks

- CSS-only visual reordering can diverge from DOM focus order.
- A sticky action card can obscure content on short viewports.
- Moving cards may change end-game page height and overlay positioning.
- Wider support cards may expose copy-length assumptions.

## Dependencies

None beyond the current UI baseline. This package is intentionally independent
of database and history work.
