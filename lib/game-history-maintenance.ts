import type { getSql } from "@/db";

export const SESSION_LIFECYCLE_POLICY = {
  maintenanceIntervalHours: 6,
  emptySessionAbandonAfterHours: 24,
  playedSessionAbandonAfterDays: 7,
  emptySessionRetentionDays: 7,
  abandonedSessionRetentionDays: 30,
  completedSessionRetentionMonths: 24,
} as const;

type HistorySql = ReturnType<typeof getSql>;

export interface SessionMaintenanceResult {
  abandonedSessions: number;
  deletedSessions: number;
}

export async function runSessionMaintenance(
  sql: HistorySql,
): Promise<SessionMaintenanceResult | null> {
  const claim = await sql`
    UPDATE qwixx_history_maintenance
    SET last_started_at = now()
    WHERE task = 'session_lifecycle'
      AND last_started_at < now() - interval '6 hours'
    RETURNING task
  `;
  if (claim.length === 0) return null;

  let rows;
  try {
    rows = await sql`
      WITH abandoned AS (
        UPDATE qwixx_game_sessions
        SET
          status = 'abandoned',
          abandoned_at = now(),
          purge_after = CASE
            WHEN latest_sequence = 0 THEN now() + interval '7 days'
            ELSE now() + interval '30 days'
          END
        WHERE status = 'in_progress'
          AND (
            (latest_sequence = 0 AND updated_at < now() - interval '24 hours')
            OR
            (latest_sequence > 0 AND updated_at < now() - interval '7 days')
          )
        RETURNING id
      ),
      deleted AS (
        DELETE FROM qwixx_game_sessions
        WHERE purge_after IS NOT NULL
          AND purge_after <= now()
        RETURNING id
      ),
      finished AS (
        UPDATE qwixx_history_maintenance
        SET
          last_completed_at = now(),
          last_abandoned_count = (SELECT count(*) FROM abandoned),
          last_deleted_count = (SELECT count(*) FROM deleted)
        WHERE task = 'session_lifecycle'
        RETURNING last_abandoned_count, last_deleted_count
      )
      SELECT last_abandoned_count, last_deleted_count
      FROM finished
    `;
  } catch (error) {
    await sql`
      UPDATE qwixx_history_maintenance
      SET last_started_at = COALESCE(last_completed_at, '-infinity'::timestamptz)
      WHERE task = 'session_lifecycle'
    `;
    throw error;
  }

  const result = rows[0] as
    | { last_abandoned_count?: string | number; last_deleted_count?: string | number }
    | undefined;
  if (!result) return null;

  return {
    abandonedSessions: Number(result.last_abandoned_count ?? 0),
    deletedSessions: Number(result.last_deleted_count ?? 0),
  };
}
