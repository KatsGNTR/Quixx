import type { AutomaticTurnNotice, GameState } from "../lib/qwixx.ts";

export const TURN_RESOLUTION_FEEDBACK_MS = 1_600;

export type GameFeedbackLayer = "turn-resolution" | "endgame" | null;

export function automaticTurnFeedbackCopy(
  notice: Pick<AutomaticTurnNotice, "outcome" | "phase">,
): { label: string; detail: string } {
  return notice.outcome === "failed"
    ? { label: "Wasted", detail: "Fehlwurf" }
    : { label: "Skipped", detail: `${notice.phase} action` };
}

export function selectGameFeedbackLayer(
  phase: GameState["phase"],
  hasTurnNotice: boolean,
): GameFeedbackLayer {
  if (hasTurnNotice) return "turn-resolution";
  return phase === "gameover" ? "endgame" : null;
}
