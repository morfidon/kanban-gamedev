// Optional browser smoke test. Run with Playwright and its Chromium installed.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const home = mkdtempSync(join(tmpdir(), "board-flow-"));
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(join(home, "tasks.db"));
db.exec("CREATE TABLE boards(project TEXT PRIMARY KEY,data TEXT NOT NULL)");
const rows = Array.from({ length: 11500 }, (_, i) => {
  const status = i < 500 ? "To Do" : i < 1500 ? "Idea" : "Completed";
  const at = new Date(Date.UTC(2025, 0, 1 + (i % 100))).toISOString();
  return {
    id: i + 1,
    status,
    title: "Transport rudy " + i,
    area: "Obszar " + (i % 10),
    priority: i % 5,
    depends: [],
    files: "path" + i,
    details: "Przetestuj pełny wagon",
    history: [
      { action: "add", status, at, note: "" },
      {
        action: status === "Completed" ? "complete" : "note",
        status,
        at,
        note: "Test zapisu",
      },
    ],
  };
});
db.prepare("INSERT INTO boards VALUES (?,?)").run("Game", JSON.stringify(rows));
db.close();
const server = spawn(
  process.execPath,
  ["plugins/codex-tasks/tasks.mjs", "--web"],
  {
    env: { ...process.env, TASK_HOME: home },
    stdio: ["ignore", "pipe", "inherit"],
  },
);
let browser;
try {
  const url = await Promise.race([
    once(server.stdout, "data").then(([chunk]) => String(chunk).trim()),
    once(server, "exit").then(() => {
      throw Error(
        "Server failed to start. Close Board.cmd before running this test.",
      );
    }),
  ]);
  assert.equal(url, "http://127.0.0.1:47631");
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
  });
  const p = await browser.newPage({
    viewport: { width: 1400, height: 950 },
    reducedMotion: "no-preference",
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(90000);
  await p.addInitScript(() => {
    window.setInterval = () => 0;
    window.EventSource = undefined;
  });
  await p.goto(url);
  await p.waitForSelector("main section");
  console.log(
    "first board ms",
    await p.evaluate(() => Math.round(performance.now())),
    "articles",
    await p.locator("article").count(),
  );
  if (process.env.LIVE) {
    const metrics = await p.evaluate(async () => {
      const { key } = await api({
        action: "claim",
        id: 1,
        thread: crypto.randomUUID(),
      });
      await load();
      const values = [];
      for (let n = 0; n < 7; n++) {
        await api({ action: "note", id: 1, key, note: "Test " + n });
        const now = performance.now();
        await load();
        void document.body.offsetHeight;
        values.push(Math.round(performance.now() - now));
      }
      return values;
    });
    console.log(
      "update ms",
      metrics,
      "median",
      metrics.slice().sort((a, b) => a - b)[3],
    );
  }
  const measurements = await p.evaluate(async () => {
    const idle = [],
      filter = [];
    for (let n = 0; n < 5; n++) {
      let now = performance.now();
      await load();
      idle.push(Math.round(performance.now() - now));
      now = performance.now();
      document.querySelector("#query").value =
        n % 2 ? "Transport rudy 4" : "Transport rudy 17";
      render();
      void document.body.offsetHeight;
      filter.push(Math.round(performance.now() - now));
    }
    const median = (values) => values.sort((a, b) => a - b)[2];
    return {
      firstRenderMs: Math.round(
        performance
          .getEntriesByType("paint")
          .find((x) => x.name === "first-contentful-paint")?.startTime || 0,
      ),
      idleMs: median(idle),
      filterMs: median(filter),
      idleBytes: performance.getEntriesByType("resource").at(-1)
        .decodedBodySize,
    };
  });
  console.log(measurements);
  if (process.env.SOAK) {
    const cdp = await p.context().newCDPSession(p);
    for (let step = 0; step <= 8; step++) {
      if (step)
        await p.evaluate(async () => {
          for (let n = 0; n < 1200; n++) await load();
        });
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      console.log({
        polls: step * 1200,
        usedSize,
        nodes: await p.locator("*").count(),
      });
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  rmSync(home, { recursive: true, force: true });
}
