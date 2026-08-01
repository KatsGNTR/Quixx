import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getSql } from "@/db";
import { buildHistoryExport, isGameId } from "@/lib/game-history-access";
import {
  claimLegacyHistory,
  consumeHistoryRateLimit,
  loadOwnedCompletedGame,
} from "@/lib/game-history-server";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ gameId: string }> };

export async function GET(
  _request: Request,
  { params }: RouteContext,
): Promise<Response> {
  const user = await getChatGPTUser();
  const { gameId } = await params;
  if (!user || !isGameId(gameId)) return notFound();

  try {
    const sql = getSql();
    if (!(await consumeHistoryRateLimit(sql, user.id, "export"))) return rateLimited();
    await claimLegacyHistory(sql, user);
    const game = await loadOwnedCompletedGame(sql, user.id, gameId);
    if (!game) return notFound();
    return new Response(JSON.stringify(buildHistoryExport(game), null, 2), {
      headers: {
        "cache-control": "no-store",
        "content-disposition": `attachment; filename="qwixx-game-${gameId}.json"`,
        "content-type": "application/json; charset=utf-8",
      },
    });
  } catch (error) {
    console.error("Game-history export failed", errorName(error));
    return json({ error: "Game history is temporarily unavailable." }, 503);
  }
}

function notFound(): Response {
  return json({ error: "Game not found." }, 404);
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
