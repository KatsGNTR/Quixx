import { getChatGPTUser } from "@/app/chatgpt-auth";
import { getSql } from "@/db";
import { isGameId } from "@/lib/game-history-access";
import {
  claimLegacyHistory,
  consumeHistoryRateLimit,
  deleteOwnedCompletedGame,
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
    if (!(await consumeHistoryRateLimit(sql, user.id, "detail"))) return rateLimited();
    await claimLegacyHistory(sql, user);
    const game = await loadOwnedCompletedGame(sql, user.id, gameId);
    return game ? json(game) : notFound();
  } catch (error) {
    console.error("Game-history detail failed", errorName(error));
    return json({ error: "Game history is temporarily unavailable." }, 503);
  }
}

export async function DELETE(
  request: Request,
  { params }: RouteContext,
): Promise<Response> {
  if (request.headers.get("sec-fetch-site") === "cross-site") return notFound();
  const user = await getChatGPTUser();
  const { gameId } = await params;
  if (!user || !isGameId(gameId)) return notFound();

  try {
    const sql = getSql();
    if (!(await consumeHistoryRateLimit(sql, user.id, "delete"))) return rateLimited();
    await claimLegacyHistory(sql, user);
    const result = await deleteOwnedCompletedGame(sql, user.id, gameId);
    if (!result.deleted) return notFound();
    console.info("Game-history deletion completed", {
      moves: result.removedMoves,
      snapshots: result.removedSnapshots,
    });
    return json({ deleted: true });
  } catch (error) {
    console.error("Game-history deletion failed", errorName(error));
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
