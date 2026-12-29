// Optional browser smoke test. Run with Playwright and its Chromium installed.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const home = mkdtempSync(join(tmpdir(), "board-flow-"));
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(join(home, "tasks.db"));
db.exec("CREATE TABLE boards(project TEXT PRIMARY KEY,data TEXT NOT NULL)");
const size = process.env.STRESS ? 50000 : 11500;
const rows = Array.from({ length: size }, (_, i) => {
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
      { action: "add", status, at, note: i === 1700 ? "Sekret archiwum" : "" },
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
const serverStart = performance.now();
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
  const startupMs = Math.round(performance.now() - serverStart);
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
    const timer = window.setInterval;
    window.setInterval = (cb, ms) => (ms === 16 ? timer(cb, ms) : 0);
    window.EventSource = undefined;
  });
  await p.goto(url);
  await p.waitForSelector("main section");
  const timing = await p.evaluate(() => {
    const request = performance.getEntriesByName(location.origin + "/api")[0];
    const visible = performance.now();
    return {
      boardMs: Math.round(visible),
      requestMs: Math.round(request.duration),
      afterResponseMs: Math.round(visible - request.responseEnd),
      bytes: request.decodedBodySize,
    };
  });
  console.log({
    startupWithMigrationMs: startupMs,
    ...timing,
    articles: await p.locator("article").count(),
  });
  assert.equal(
    await p.evaluate(() => tasks.find((t) => t.id === 1701).eventCount),
    2,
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
    const gaps = [];
    let then = performance.now();
    const timer = setInterval(() => {
      let now = performance.now();
      gaps.push(now - then);
      then = now;
    }, 16);
    const idle = [],
      filter = [];
    for (let n = 0; n < 5; n++) {
      let now = performance.now();
      await load();
      idle.push(Math.round(performance.now() - now));
      now = performance.now();
      document.querySelector("#query").value =
        n % 2 ? "Transport rudy 4" : "Transport rudy 17";
      await render();
      void document.body.offsetHeight;
      filter.push(Math.round(performance.now() - now));
      if (!n) window.cold = filter[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
    clearInterval(timer);
    const median = (values) => values.sort((a, b) => a - b)[2];
    return {
      firstRenderMs: Math.round(
        performance
          .getEntriesByType("paint")
          .find((x) => x.name === "first-contentful-paint")?.startTime || 0,
      ),
      idleMs: median(idle),
      maxGap: Math.round(Math.max(...gaps)),
      filterMs: median(filter),
      cold: window.cold,
      samples: filter,
      idleBytes: performance.getEntriesByType("resource").at(-1)
        .decodedBodySize,
    };
  });
  console.log(measurements);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        "### " + size + " cards · " + process.env.GITHUB_SHA?.slice(0, 7),
        "| Server with migration | First board | HTTP | After response | First search | Median filter | Max timer gap |",
        "|---:|---:|---:|---:|---:|---:|---:|",
        "| " +
          [
            startupMs,
            timing.boardMs,
            timing.requestMs,
            timing.afterResponseMs,
            measurements.cold,
            measurements.filterMs,
            measurements.maxGap,
          ].join(" ms | ") +
          " ms |",
        "",
      ].join("\n"),
    );
  }
  assert.equal(measurements.idleBytes, 0);
  if (process.env.BUDGET) {
    assert(measurements.filterMs < (size > 12000 ? 300 : 150), "Filter median");
    assert(
      measurements.cold < (size > 12000 ? 4500 : 2000),
      "First full search",
    );
    assert(
      measurements.maxGap < (size > 12000 ? 900 : 500),
      "Main thread stalled",
    );
  }
  assert(await p.evaluate(() => !!archiveSearch?.ids));
  await p.fill("#query", "Sekret archiwum");
  await p.waitForSelector('article[data-id="1701"]');
  await p.click('article[data-id="1701"] strong');
  await p.waitForSelector('dialog:has-text("Sekret archiwum")');
  await p.keyboard.press("Escape");
  await p.fill("#query", "Transport rudy 4");
  await p.waitForSelector("[data-deferred]", { state: "attached" });
  assert(
    await p.evaluate(() => {
      const el = document.querySelector("[data-deferred]").closest("details");
      el.querySelector("summary").focus();
      return !!el.querySelector("article");
    }),
  );
  async function switchBoards() {
    await p.evaluate(async () => {
      for (const name of ["Empty", "Game"]) {
        project = name;
        previousViewReset();
        remember("query", "");
        await load();
        if (snapshot.project !== name || archiveSearch)
          throw Error("Stale project");
      }
    });
    assert.equal(await p.evaluate(() => snapshot.tasks.length), size);
  }
  await switchBoards();
  await switchBoards();
  if (!process.env.STRESS) {
    await p.evaluate(() => {
      window.Worker = undefined;
    });
    await p.fill("#query", "Sekret archiwum");
    await p.waitForSelector('article[data-id="1701"]');
    await switchBoards();
  }
  console.log("PASS lazy archive search, keyboard access and project changes");
  if (process.env.SOAK) {
    const cdp = await p.context().newCDPSession(p);
    const wall = process.env.SOAK === "8h";
    const count = process.env.SOAK === "quick" ? 12 : 1200;
    const start = Date.now();
    const samples = [];
    for (let step = 0; step <= 8; step++) {
      if (step) {
        for (let batch = 0; batch < count; batch += 12) {
          if (wall) {
            for (let i = 1; i <= 12; i++) {
              const due = start + ((step - 1) * count + batch + i) * 3000;
              await new Promise((resolve) =>
                setTimeout(resolve, Math.max(0, due - Date.now())),
              );
              await p.evaluate(() => load());
            }
          } else
            await p.evaluate(async () => {
              for (let n = 0; n < 12; n++) await load();
            });
        }
        await switchBoards();
      }
      await cdp.send("HeapProfiler.collectGarbage");
      const { usedSize } = await cdp.send("Runtime.getHeapUsage");
      samples.push({
        polls: step * count,
        usedSize,
        nodes: await p.locator("*").count(),
      });
      console.log(samples.at(-1));
    }
    assert(
      samples.at(-1).usedSize < samples[2].usedSize * 1.35 + 8000000,
      "Retained heap growth",
    );
    assert(
      samples.at(-1).nodes <= samples[2].nodes + 50,
      "Unexpected DOM growth",
    );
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
