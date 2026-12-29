// Compare full reads and batches of concurrent local HTTP writes.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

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
  let tag, revision;
  async function request(args = {}) {
    const headers = {
      origin: url,
      "content-type": "application/json",
      "x-delta": "1",
    };
    if (tag) {
      headers["x-board-version"] = tag;
      headers["x-revision"] = String(revision);
    }
    const res = await fetch(url + "/api", {
      method: "POST",
      headers,
      body: JSON.stringify({ project: "Game", ...args }),
    });
    const text = await res.text();
    assert(res.ok, text.slice(0, 200));
    if (!text) return null;
    const data = JSON.parse(text);
    if (!args.action) {
      tag = res.headers.get("x-board-version");
      revision = data.revision;
    }
    return { ...data, bytes: Buffer.byteLength(text) };
  }
  const jobs = [];
  for (let id = 1; id <= (process.env.STRESS ? 20 : 10); id++) {
    const { key } = await request({
      action: "claim",
      id,
      thread: randomUUID(),
    });
    jobs.push({ action: "note", id, key });
  }
  const start = performance.now();
  const initial = await request();
  console.log(
    "initial ms",
    Math.round(performance.now() - start),
    "bytes",
    initial.bytes,
  );
  assert.equal(initial.tasks.length, size);
  assert.equal(await request(), null);
  for (let n = 0; n < 3; n++) {
    let now = performance.now();
    await Promise.all(jobs.map((j) => request({ ...j, note: "Test " + n })));
    const batch = Math.round(performance.now() - now);
    now = performance.now();
    const update = await request();
    console.log({
      batch,
      read: Math.round(performance.now() - now),
      bytes: update.bytes,
      count: update.tasks.length,
    });
    if (process.env.BUDGET) {
      assert(batch < 1500, "Concurrent write budget");
      assert(update.bytes < 65536, "Delta payload budget");
      assert(revision != null);
    }
    if (revision != null) {
      assert.equal(update.tasks.length, jobs.length);
      assert(
        update.tasks.every(
          (t) => !t.key && t.history.at(-1).note === "Test " + n,
        ),
      );
    }
  }
} finally {
  if (server.exitCode === null) {
    const exited = once(server, "exit");
    server.kill();
    await exited;
  }
  rmSync(home, { recursive: true, force: true });
}
