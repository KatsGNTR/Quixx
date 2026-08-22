import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getSql } from "@/db";
import {
  claimLegacyHistory,
  consumeHistoryRateLimit,
  listOwnedScoreTrends,
} from "@/lib/game-history-server";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "Sign in to view score trends." }, 401);

  try {
    const sql = getSql();
    const allowed = await consumeHistoryRateLimit(sql, user.id, "trends");
    if (!allowed) {
      return json(
        { error: "Too many history requests. Try again in a minute." },
        429,
        { "retry-after": "60" },
      );
    }
    const claimed = await claimLegacyHistory(sql, user);
    if (claimed > 0) console.info("Legacy game history linked", { sessions: claimed });
    return json(await listOwnedScoreTrends(sql, user.id));
  } catch (error) {
    console.error("Game-history trends failed", errorName(error));
    return json({ error: "Score trends are temporarily unavailable." }, 503);
  }
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store", ...headers },
  });
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}
