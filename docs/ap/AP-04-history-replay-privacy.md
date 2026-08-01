# AP-04 — History, replay, export, and privacy

## Outcome

Players can inspect their completed games in an authenticated history view, replay
them deterministically, export their data, and delete games without exposing one
player's records to another.

## Status

Complete as of 2026-08-01. The production release is Sites version 17 with
Drizzle migration `0002_nasty_lenny_balinger.sql`.

## Context

Completed human games are already persisted in Neon. The database stores a
canonical command stream plus snapshots, but the product does not yet expose a
history or replay experience. Local table games also need an explicit ownership
model: all participants play in one browser, while the signed-in host owns the
stored record.

History is an account feature, not a public statistics surface. Owner scoping,
data minimization, deletion, and clear privacy copy are part of the feature
rather than follow-up work.

## Scope

### History API

- Add server-side list and detail endpoints that derive the owner from the
  trusted Sites identity.
- Never accept an arbitrary owner identifier as authorization.
- Return compact list records: game ID, mode, timestamps, completion status,
  player labels, winner, scores, and schema/version metadata.
- Keep large initial-state, latest-state, snapshot, and command payloads out of
  list queries.
- Add cursor-based pagination and indexes that match the actual owner/time
  access pattern.

### History UI

- Add a signed-in history page with loading, empty, error, and pagination
  states.
- Show enough metadata to distinguish games without revealing more player data
  than needed.
- Explain that local table games are attached to the signed-in host's account.
- Keep anonymous games outside account history unless a future, explicit claim
  flow is designed.

### Deterministic replay

- Reconstruct the game from its initial state or nearest compatible snapshot.
- Apply the ordered canonical command stream through the shared TypeScript
  engine.
- Provide play, pause, previous, next, and jump-to-turn controls.
- Detect unsupported schema or engine versions and show a safe compatibility
  message instead of silently producing a different result.
- Treat snapshots as acceleration only; commands remain the replay source of
  truth.

### Export and deletion

- Define a versioned JSON export containing game metadata, participants,
  commands, and the minimum state needed for independent replay.
- Allow an owner to export an individual game and, if practical, request an
  account-level export.
- Allow an owner to delete a game.
- Delete dependent moves and snapshots in the same transaction or by verified
  cascading foreign keys.
- Decide and document whether deletion events themselves need a minimal,
  non-game-content audit record.

### Privacy and security

- Document stored fields, purpose, retention, ownership, export, and deletion
  behavior in user-facing language.
- Validate all detail, replay, export, and delete operations against the
  authenticated owner.
- Avoid logging full command streams, snapshots, emails, tokens, or private
  request bodies.
- Rate-limit enumeration-prone endpoints and return indistinguishable
  not-found/unauthorized responses where appropriate.

## Out of scope

- Public profiles, public game links, and global leaderboards.
- Live multiplayer rooms or spectating.
- Strength calibration and ranking methodology.
- Claiming previously anonymous games after sign-in.
- Social features such as comments, reactions, or sharing.

## Acceptance criteria

- A signed-in user can list only their own retained games.
- Direct requests for another user's game do not reveal whether it exists.
- History list queries do not fetch command, snapshot, initial-state, or
  latest-state payloads.
- A supported completed game replays to the same final state and scores as its
  stored result.
- Unsupported versions fail visibly and safely.
- A per-game export is versioned and documented.
- Deleting a game removes its participant, move, and snapshot data as defined
  by the retention decision.
- Anonymous games are not exposed in account history.
- Product copy clearly states how local table games are associated with the
  signed-in host.
- Automated tests cover owner isolation, pagination, replay determinism,
  export, and deletion.

## Verification

1. Create completed games for two test identities and verify mutual isolation
   through both list and direct-detail requests.
2. Inspect the generated SQL or query plan to confirm list projections and
   indexes are bounded.
3. Replay fixtures from initial state and from intermediate snapshots, then
   compare canonical final states.
4. Export a game, validate the export schema, and replay it independently.
5. Delete a game and verify that no dependent participant, move, or snapshot
   rows remain.
6. Run authorization tests with missing, expired, and forged identity input.
7. Review logs and error responses for token, identity, and game-content
   leakage.

## Risks and mitigations

- **Replay drift after engine changes:** version stored games and maintain
  compatibility fixtures or explicit migrations.
- **Cross-account data exposure:** centralize owner-scoped lookup helpers and
  test direct object references.
- **Large history responses and database egress:** use narrow projections,
  pagination, and detail-on-demand.
- **Ambiguous local-player ownership:** describe the host-owned model before
  storing and in history.
- **Incomplete deletion:** enforce database relationships and verify deletion
  transactionally.

## Dependencies

- [AP-03: Session Lifecycle and Retention](AP-03-session-lifecycle.md)
- Stable command and snapshot versioning in the shared engine.
- Trusted Sites identity available to server handlers.

## Delivered implementation

- `/history` provides loading, empty, error, cursor pagination, replay,
  versioned JSON export, and permanent deletion states.
- `/api/history` selects only compact completed-game summary fields and derives
  ownership from the stable Sites user ID.
- `/api/history/:gameId` and `/api/history/:gameId/export` use the same
  owner-scoped lookup and indistinguishable not-found behavior.
- `lib/game-replay.ts` validates the full command stream and final state before
  using only matching snapshots as accelerators.
- `qwixx_game_sessions.owner_user_id` and the
  `(owner_user_id, completed_at, id)` index support stable cursor access.
- `qwixx_history_rate_limits` enforces bounded per-owner route windows without
  storing request bodies, commands, state, emails, or game IDs.
- Session deletion relies on verified `ON DELETE CASCADE` foreign keys. No
  durable deletion audit is retained; logs contain aggregate child counts only.
- Automated tests cover identity parsing, owner scoping, pagination, replay
  determinism and corruption, versioned export, and cascading deletion counts.

Account-level bulk export was judged unnecessary for acceptance because the
required per-game export is portable and bounded. Resume of unfinished games
remains separate future work.

## Completion verification

- 33 TypeScript engine, recorder, identity, owner, pagination, replay, export,
  and deletion tests passed.
- The production vinext worker build and three rendered-HTML tests passed.
- Migration `0002_nasty_lenny_balinger.sql` was applied to temporary Neon child
  branch `br-winter-field-asxt98ve`, inherited from production.
- The schema diff contained only the owner column, composite history index,
  rate-limit table, and its primary key.
- Synthetic branch data verified two-owner isolation, cursor progression,
  rate-limit increments, foreign-delete denial, and cascading deletion to zero
  session, move, and snapshot rows.
- The temporary branch was deleted after verification.
