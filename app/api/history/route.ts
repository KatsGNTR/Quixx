import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getSql } from "@/db";
import {
  decodeHistoryCursor,
  normalizeHistoryLimit,
} from "@/lib/game-history-access";
import {
  claimLegacyHistory,
  consumeHistoryRateLimit,
  listOwnedCompletedGames,
} from "@/lib/game-history-server";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "Sign in to view game history." }, 401);

  const url = new URL(request.url);
  const cursorValue = url.searchParams.get("cursor");
  const cursor = decodeHistoryCursor(cursorValue);
  if (cursorValue && !cursor) return json({ error: "Invalid page cursor." }, 400);
  const limit = normalizeHistoryLimit(url.searchParams.get("limit"));

  try {
    const sql = getSql();
    const allowed = await consumeHistoryRateLimit(sql, user.id, "list");
    if (!allowed) return rateLimited();
    const claimed = await claimLegacyHistory(sql, user);
    if (claimed > 0) console.info("Legacy game history linked", { sessions: claimed });
    return json(await listOwnedCompletedGames(sql, user.id, limit, cursor));
  } catch (error) {
    console.error("Game-history list failed", errorName(error));
    return json({ error: "Game history is temporarily unavailable." }, 503);
  }
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

function rateLimited(): Response {
  return Response.json(
    { error: "Too many history requests. Try again in a minute." },
    { status: 429, headers: { "cache-control": "no-store", "retry-after": "60" } },
  );
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}
