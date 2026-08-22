# AP-07 — Automatic turn resolution

## Outcome

Human turns do not stop on an action that has no legal mark. The game records
the required pass automatically and gives clear, brief feedback when an action
is skipped or an active player receives a Fehlwurf because neither action
produced a mark.

## Status

- Priority: P0
- State: Complete
- Completed: 2026-08-22
- Product surface: Browser trainer and local table, including iPad mode
- Schema impact: None

## Context

The engine always offers `pass` so a human can currently advance an action even
when no row cell is legal. Requiring that click adds friction without adding a
decision. The active player still receives the standard Qwixx penalty when
both the white and colored actions end without a mark.

Automatic resolution must remain part of the canonical command history. It
may remove a redundant interaction, but it must not bypass the deterministic
engine or manufacture a state change that replay cannot reproduce.

## Scope

- Detect a human white or colored action whose legal options contain no mark.
- Apply the existing canonical `pass` command automatically.
- Continue through consecutive unavailable human actions and normal bot
  actions until the next human decision or manual roll is required.
- Show `Skipped` for an automatically passed action that does not create a
  penalty.
- Show `Fail` when an automatic colored pass ends the active player's turn
  without any mark and therefore applies a Fehlwurf.
- Use a short red transition derived from the existing active-player name
  animation language without changing the accepted iPad geometry.
- Announce the feedback through a polite live region and respect reduced-motion
  preferences.
- Persist every automatic pass with its phase, round, sequence, and resulting
  state exactly like a manually submitted pass.

## Out of scope

- Changing when Qwixx penalties apply.
- Automatically choosing among one or more legal marks.
- Skipping a manual dice roll.
- Changing bot policy or strength semantics.
- Adding a new command or game-state version.

## Acceptance criteria

- A human action with zero legal marks advances without a pass-button click.
- An action with at least one legal mark never advances automatically.
- Consecutive unavailable white actions resolve deterministically.
- An active player with a white mark but no colored mark sees `Skipped` and
  receives no penalty.
- An active player with no mark across the turn sees `Fail` and receives
  exactly one penalty.
- Automatic passes appear in ordered persisted history and replay to the same
  state.
- Browser, local-table, and iPad surfaces show feedback without blocking later
  interaction.
- Existing game-state versions 1 through 4 retain their replay semantics.

## Verification

1. Unit-test unavailable white and colored actions, consecutive automatic
   passes, penalty behavior, and the stop condition when a legal mark exists.
2. Record an automatically resolved turn and replay its command stream.
3. Assert the rendered feedback copy and accessible live-region semantics.
4. Run the complete engine, history, build, render, and Python verification
   gates.

## Implementation record

- `advanceAutomationsWithTrace` advances bots and unavailable human actions
  through the existing `applyCommand` boundary and returns one ordered trace.
- Simultaneous white actions are scanned independently, so an unavailable seat
  does not wait behind another human who still has a legal choice.
- The browser recorder persists the initiating command and every traced bot or
  automatic pass in one ordered batch.
- Brief red `Skipped` and `Fail` overlays share the active-player transition
  timing, remain non-interactive, announce politely, and inherit reduced-motion
  behavior.
- Engine regressions cover empty turns, white-mark/no-color turns, concurrent
  white actions, consecutive skips, and the legal-choice stop condition.

## Risks and mitigations

- **Hidden rule changes:** use only `legalOptions` and `applyCommand`; the
  automation layer never mutates rows, locks, or penalties directly.
- **Lost history commands:** return the same traced command records used for bot
  advancement and send them through the existing recorder.
- **Animation backlog:** queue brief notices and never delay canonical state
  advancement or save acknowledgements.
- **iPad disruption:** render feedback as an overlay without moving scorecards
  or the shared dice hub.

## Dependencies

- Deterministic command application in `lib/qwixx.ts`.
- Ordered persistence from AP-03.
- Existing browser and iPad feedback language.
