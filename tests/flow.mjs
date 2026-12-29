// Optional browser smoke test. Run with Playwright and its Chromium installed.
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chromium } from "playwright-core";
const home = mkdtempSync(join(tmpdir(), "board-flow-"));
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
  p.setDefaultTimeout(5000);
  await p.goto(url);
  await p.waitForSelector("main section");
  const act = (action, args = {}) =>
    p.evaluate((a) => api(a), { action, ...args });
  const refresh = () => p.evaluate(() => load());
  const claim = async (id) =>
    (await act("claim", { id, thread: randomUUID() })).key;
  for (const title of ["Antena", "Zapis", "UI"]) await act("add", { title });
  await refresh();
  const card = await p.waitForSelector('article[data-id="1"]');
  const key = await claim(1);
  await refresh();
  assert(
    await card.evaluate(
      (el) =>
        el.isConnected && el.closest("section").dataset.lane === "In Progress",
    ),
  );
  await act("complete", { id: 1, key, note: "OK" });
  assert(
    await p.evaluate(async () => {
      await load();
      return !!document.querySelector(".tick");
    }),
  );
  await p.dblclick('[data-id="2"] strong');
  await p.fill("article input", "Zmiana");
  await act("add", { title: "Nowe" });
  await refresh();
  assert.equal(await p.inputValue("article input"), "Zmiana");
  await p.press("article input", "Escape");
  await p.waitForSelector("article input", { state: "detached" });
  await p.evaluate(() => window.dispatchEvent(new Event("blur")));
  await act("block", { key: await claim(3), id: 3, note: "Brak sceny" });
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await p.waitForSelector("#recapText");
  assert.match(await p.innerText("#recapText"), /Wymaga uwagi 1/);
  await p.click("#clearRecap");
  await p.click("[data-alert]");
  await p.keyboard.press("Escape");
  await p.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await p.evaluate(() => mode()), "off");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.click("[aria-label=Ustawienia]");
  await p.selectOption("#motion", "dynamic");
  await p.uncheck("#autoPref");
  await p.keyboard.press("Escape");
  await p.fill("#thought", "Wagon");
  await p.press("#thought", "Enter");
  await p.waitForSelector('[data-i="5"]');
  const thought = await p.locator('[data-i="5"]').boundingBox();
  const lane = await p.locator("main section:first-child").boundingBox();
  await p.mouse.move(thought.x + 10, thought.y + 10);
  await p.mouse.down();
  await p.mouse.move(lane.x + 20, lane.y + 20, { steps: 10 });
  await p.waitForFunction(() => !!dragged);
  const added = await act("add", {
    title: "Aktualizacja podczas przeciągania",
  });
  await p.waitForFunction(() => dirty);
  assert(
    await p.evaluate(
      () =>
        !!dragged &&
        !tasks.some((t) => t.title === "Aktualizacja podczas przeciągania"),
    ),
  );
  await p.mouse.move(lane.x + 24, lane.y + 24);
  await p.mouse.up();
  await p.waitForSelector('article[data-id="' + added.selected + '"]');
  await p.waitForSelector('article[data-id="5"]');
  await p.keyboard.press("Control+z");
  await p.waitForSelector('[data-i="5"]');
  await p.click("#focusMode");
  await p.click("#focusMode");
  await p.waitForSelector(".ghost,#dropSpace", { state: "detached" });
  await p.click("[aria-label=Ustawienia]");
  await p.selectOption("#motion", "off");
  await p.keyboard.press("Escape");
  await p.click("#focusMode");
  assert(await p.evaluate(() => !document.getAnimations().length));
  await p.click("#focusMode");
  // An unchanged web poll must be empty. An external SQLite commit must
  // invalidate it, even if the same web process did not write the change.
  const checkPoll = async (status) => {
    const response = p.waitForResponse(
      (r) => r.url() === url + "/api" && r.request().method() === "POST",
    );
    await refresh();
    assert.equal((await response).status(), status);
  };
  await checkPoll(204);
  const db = new DatabaseSync(join(home, "tasks.db"));
  db.exec(`BEGIN IMMEDIATE;
 UPDATE events SET data=json_set(data,'$.at','2020-01-01T10:00:00.000Z') WHERE project='Game' AND id=1;
 UPDATE boards SET rev=rev+1 WHERE project='Game';
 UPDATE cards SET rev=(SELECT rev FROM boards WHERE project='Game') WHERE project='Game' AND id=1;COMMIT;`);
  db.close();
  await checkPoll(200);
  await p.waitForSelector('article[data-id="1"]', { state: "detached" });
  await p.click("main details summary");
  await p.waitForSelector('article[data-id="1"]');
  await p.click("[data-log]");
  assert.match(await p.inputValue("#logText"), /Antena/);
  await p.keyboard.press("Escape");
  await p.click("#add");
  await p.fill('[name="title"]', "Projekt mostu");
  await p.fill('[name="details"]', "Szkic");
  await p.reload();
  await p.waitForSelector("main section");
  await p.click("#add");
  assert.equal(await p.inputValue('[name="details"]'), "Szkic");
  await p.click("dialog button.primary");
  await p.waitForSelector("dialog", { state: "hidden" });
  await p.click("#add");
  assert.equal(await p.inputValue('[name="title"]'), "");
  await p.keyboard.press("Escape");
  await p.fill("#thought", "Niezapisany pomysł");
  await p.reload();
  await p.waitForSelector("main section");
  assert.equal(await p.inputValue("#thought"), "Niezapisany pomysł");
  await p.fill("#thought", "");
  await p.focus('article[data-id="2"]');
  await p.keyboard.press("F2");
  await p.waitForSelector("article input");
  await p.keyboard.press("Escape");
  await p.keyboard.press("Control+k");
  await p.press("#commandQuery", "ArrowDown");
  await p.keyboard.press("ArrowDown");
  assert(
    await p.evaluate(
      () =>
        document.activeElement ===
        document.querySelector("#results button:nth-child(2)"),
    ),
  );
  await p.keyboard.press("Escape");
  for (const width of [3440, 1280, 1024, 720, 375, 320]) {
    await p.setViewportSize({ width, height: 800 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  console.log(
    "PASS idle HTTP, external commit, collapsed history, drafts, keyboard and responsive layouts",
  );
  // Independent process, same database. No explicit calls to load().
  await p.waitForFunction(() => stream?.readyState === 1);
  const worker = spawn(process.execPath, ["plugins/codex-tasks/tasks.mjs"], {
    env: { ...process.env, TASK_HOME: home },
  });
  const replies = createInterface({ input: worker.stdout })[
    Symbol.asyncIterator
  ]();
  let seq = 0;
  async function rpc(action, args) {
    worker.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: ++seq,
        method: "tools/call",
        params: {
          name: action ? "task" : "board",
          arguments: { project: "Game", action, ...args },
        },
      }) + "\n",
    );
    const result = JSON.parse((await replies.next()).value).result;
    assert(!result.isError, JSON.stringify(result.content).slice(0, 200));
    return result.structuredContent;
  }
  try {
    const first = await rpc("add", { title: "Lokomotywa", files: "Rail.gd" });
    const second = await rpc("add", { title: "Tor", files: "Rail.gd" });
    await p.waitForSelector('article[data-id="' + second.selected + '"]');
    const job = await rpc("claim", {
      id: first.selected,
      thread: randomUUID(),
    });
    await p.waitForFunction(
      (id) => tasks.find((t) => t.id === id)?.conflicts.length === 1,
      second.selected,
    );
    await rpc("note", {
      id: first.selected,
      key: job.key,
      note: "Kontrola szyn",
    });
    await p.waitForSelector(".activity:has-text('Kontrola szyn')");
    const full = await rpc(null, {});
    assert.equal(
      full.tasks.find((x) => x.id === first.selected).history.length,
      3,
    );
    assert(!full.tasks.some((t) => t.key));
    await p.evaluate(() => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      if (stream) throw Error("Hidden stream still connected");
    });
    await rpc("note", {
      id: first.selected,
      key: job.key,
      note: "Po powrocie",
    });
    await p.evaluate(() => {
      delete document.hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await p.waitForSelector(".activity:has-text('Po powrocie')");
    await p.waitForFunction(() => stream?.readyState === 1);
    await p.evaluate(() => stream.close());
    await rpc("complete", { id: first.selected, key: job.key, note: "OK" });
    await p.waitForFunction(
      (id) => tasks.find((t) => t.id === id)?.conflicts.length === 0,
      second.selected,
      { timeout: 7500 },
    );
    console.log(
      "PASS cross-process SSE, complete MCP history, derived conflicts and polling recovery",
    );
  } finally {
    worker.stdin.end();
    await once(worker, "close");
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS motion, card identity, editing, return recap, alerts, drag, undo, focus and reduced motion",
  );
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  rmSync(home, { recursive: true, force: true });
}
