import assert from "node:assert/strict";
import test from "node:test";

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

async function renderHistoryHtml() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("history-test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  const response = await worker.fetch(
    new Request("http://localhost/history", {
      headers: {
        accept: "text/html",
        "oai-authenticated-user-id": "rendered-history-user",
        "oai-authenticated-user-email": "history@example.com",
      },
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
  assert.equal(response.status, 200);
  return response.text();
}

test("renders production social preview metadata", async () => {
  const html = await renderRootHtml();
  assert.match(html, /property="og:image" content="https:\/\/qwixx-strength-lab\.sora-mastery\.chatgpt\.site\/og\.png"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.doesNotMatch(html, /codex-preview/);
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

test("requires setup and uses one Start game action for both live modes", async () => {
  const html = await renderRootHtml();
  assert.match(html, /Start a new game/);
  assert.match(html, />Start game<\/button>/);
  assert.doesNotMatch(html, /Start iPad table/);
});

test("renders a non-blocking game-history status", async () => {
  const html = await renderRootHtml();
  assert.match(html, /History starts after the first move/);
  assert.match(html, /role="status"/);
});

test("renders the versioned provisional Race seat-shadow benchmark", async () => {
  const html = await renderRootHtml();
  assert.match(html, /Race benchmark/);
  assert.match(html, /Provisional · Signal v4/);
  assert.match(html, /score ratio/);
  assert.match(html, /Seat shadow/);
  assert.match(html, /your exact game/);
  assert.match(html, /same rolls, opponent actions, shared row locks, and game end/);
  assert.match(html, /ratio can exceed 100%/i);
  assert.doesNotMatch(html, />1,175</);
});

test("renders private score-trend filters and an accessible loading state", async () => {
  const html = await renderHistoryHtml();
  assert.match(html, /Score trends/);
  assert.match(html, /Player name/);
  assert.match(html, /Match type/);
  assert.match(html, />Players</);
  assert.match(html, /Loading score trends/);
  assert.match(html, /Training and local/);
  assert.match(html, /Dots are completed-game scores/);
  assert.match(html, /least-squares trend/);
});
