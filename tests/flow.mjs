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
  await p.dragAndDrop('[data-i="5"]', "main section:first-child");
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
  await p.setViewportSize({ width: 375, height: 800 });
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= 375));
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
