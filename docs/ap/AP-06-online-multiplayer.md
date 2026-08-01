# AP-06 — Server-authoritative online multiplayer

## Outcome

Remote players can join a room and complete a Qwixx game through a
server-authoritative protocol that preserves simultaneous private decisions,
supports reconnection, and leaves the existing local and solo modes unchanged.

## Status

Planned, intentionally after the nearer-term layout, operational, and
persistence work.

## Context

The shared TypeScript engine already models a deterministic
`GameState + Command -> GameState` transition. Online play should wrap that
contract instead of duplicating rules in the client. The server owns the room
state, validates commands, assigns sequence numbers, and decides when private
white-dice responses may be revealed.

Local table and browser solo play remain valuable offline-capable product
surfaces. Online multiplayer is an additional mode, not a replacement
architecture.

## Scope

### Protocol and authority

- Define versioned room, player, command, event, and snapshot envelopes.
- Run every accepted action through the shared rules engine on the server.
- Assign monotonically increasing room sequence numbers.
- Require commands to reference the expected room/game version and reject stale
  or duplicate submissions idempotently.
- Define explicit room states for lobby, active turn phases, completed,
  abandoned, and expired.

### Turn privacy and coordination

- Collect each eligible player's white-dice choice privately.
- Do not reveal individual choices until all required responses arrive or the
  phase deadline resolves.
- Apply and broadcast the resolved white phase in a deterministic order.
- Restrict the colored-dice action to the active player.
- Define timeout, pass, disconnect, and forfeiture behavior before UI work.

### Connection and reconnection

- Choose and document a transport, initially Server-Sent Events plus commands
  over HTTP or WebSocket if bidirectional requirements justify it.
- Issue scoped reconnect credentials that do not expose account or database
  secrets.
- On reconnect, provide a trusted snapshot plus subsequent sequenced events.
- Detect gaps, duplicated events, and incompatible protocol versions.
- Provide clear presence and connection-state signals without making presence
  authoritative for game rules.

### Identity, abuse, and lifecycle

- Use trusted Sites identity for authenticated rooms.
- Define whether invitation-only guest seats exist and how they are scoped.
- Rate-limit room creation, joining, and command submission.
- Validate seat ownership on every command.
- Define room expiry, abandonment, cleanup, and retention.
- Keep online-room persistence distinguishable from local-table and solo-game
  records.

### Delivery phases

1. Write protocol and state-machine fixtures.
2. Build an in-memory authoritative room actor with deterministic tests.
3. Add durable room/event storage and reconnection recovery.
4. Add the selected real-time transport and load/failure testing.
5. Build lobby, room, turn, reconnect, and completion UI.
6. Integrate completed online games with the retention/history model.

## Out of scope

- Replacing the local table or browser solo implementations.
- Public matchmaking, rankings, tournaments, or monetization.
- Voice, video, or general-purpose chat.
- Spectator mode in the first release.
- Offline continuation of a live online room.
- Trusting a client-provided final state or score.

## Acceptance criteria

- The server is the only authority that advances canonical room state.
- Invalid, stale, duplicate, out-of-turn, and wrong-seat commands are rejected
  without corrupting the room.
- Private white-dice choices are not exposed before the phase resolves.
- Every accepted transition has an ordered, versioned event.
- A disconnected player can reconnect from a snapshot/event boundary without
  losing or duplicating an accepted action.
- Room expiry and abandonment behavior are deterministic and documented.
- Authentication, guest-seat policy, rate limits, and reconnect-token handling
  pass a security review.
- Local table and browser solo behavior and tests remain unchanged.
- Load and recovery tests cover the declared initial concurrency target.
- Completed online games integrate with the chosen retention and history rules
  without weakening owner isolation.

## Verification

1. Run protocol fixtures against the shared engine and compare canonical state
   hashes after every accepted command.
2. Race simultaneous, duplicate, delayed, and reordered commands.
3. Inspect client-visible events before white-phase resolution for private-data
   leakage.
4. Kill and restart the room process, recover from durable state, and compare
   the resulting game state.
5. Disconnect and reconnect each seat at every turn phase.
6. Exercise expired credentials, seat swapping, forged room IDs, and rate
   limits.
7. Load-test the stated room/player target and record latency and recovery
   behavior.
8. Run the complete local table, browser solo, engine, and persistence test
   suites.

## Risks and mitigations

- **Split-brain room authority:** use one authoritative actor/lease per room and
  version every state transition.
- **Private choice leakage:** separate private submissions from public resolved
  events and test serialized payloads.
- **Reconnect divergence:** recover from versioned snapshots plus ordered
  events, with gap detection.
- **Transport complexity:** specify protocol semantics independently of the
  chosen transport.
- **Unbounded abandoned rooms:** enforce explicit expiry and cleanup policies.
- **Local-mode regressions:** keep online adapters outside the shared engine and
  preserve existing product contracts.

## Dependencies

- [AP-02: Operations and CI](AP-02-operations-ci.md)
- [AP-03: Session Lifecycle and Retention](AP-03-session-lifecycle.md)
- Stable engine, command, snapshot, and protocol versioning.
- Trusted server identity and a defined guest/invitation policy.
