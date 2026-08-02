import assert from "node:assert/strict";
import test from "node:test";

const developmentPreviewMeta =
  /<meta(?=[^>]*\bname=["']codex-preview["'])(?=[^>]*\bcontent=["']development["'])[^>]*>/i;

async function renderRootHtml() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  const response = await worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("content-type") ?? "",
    /^text\/html\b/i,
  );
  return response.text();
}

test("renders development preview metadata", async () => {
  assert.match(await renderRootHtml(), developmentPreviewMeta);
});

test("renders desktop support cards in semantic reading order", async () => {
  const html = await renderRootHtml();
  const scoreSheet = html.indexOf("board-panel player-sheet");
  const primaryPanel = html.indexOf('class="side-panel"');
  const actionCard = html.indexOf('class="action-card"');
  const playersCard = html.indexOf('class="players-card"');
  const secondaryPanel = html.indexOf('class="secondary-panel"');
  const strengthCard = html.indexOf('class="strength-card"');
  const activityCard = html.indexOf('class="activity-card"');

  assert.ok(scoreSheet >= 0, "score sheet is rendered");
  assert.ok(primaryPanel > scoreSheet, "turn and players follow the score sheet");
  assert.ok(actionCard > primaryPanel, "action card is first in the primary panel");
  assert.ok(playersCard > actionCard, "players follow the action card");
  assert.ok(secondaryPanel > playersCard, "secondary panel follows primary context");
  assert.ok(strengthCard > secondaryPanel, "strength is first in the secondary panel");
  assert.ok(activityCard > strengthCard, "activity follows strength");
});

test("renders a non-blocking game-history status", async () => {
  const html = await renderRootHtml();
  assert.match(html, /History starts after the first move/);
  assert.match(html, /role="status"/);
});

test("renders the versioned provisional training signal without a fake rating", async () => {
  const html = await renderRootHtml();
  assert.match(html, /Training signal/);
  assert.match(html, /Provisional · Signal v1/);
  assert.match(html, /decision signal/);
  assert.match(html, /in-game evidence/);
  assert.match(html, /width:0%/);
  assert.doesNotMatch(html, />1,175</);
});
