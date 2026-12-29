import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, delimiter } from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
const home = mkdtempSync(join(tmpdir(), "board-crash-")),
  cwd = join(home, "game"),
  project = "Crash";
const clients = [];
async function client() {
  const child = spawn(process.execPath, ["plugins/codex-tasks/tasks.mjs"], {
    env: {
      ...process.env,
      TASK_HOME: home,
      MOCK_HOLD: "1",
      PATH: home + delimiter + process.env.PATH,
    },
    stdio: ["pipe", "pipe", "inherit"],
  });
  clients.push(child);
  const lines = createInterface({ input: child.stdout })[
    Symbol.asyncIterator
  ]();
  let id = 0;
  async function rpc(method, params) {
    child.stdin.write(
      JSON.stringify({ jsonrpc: "2.0", method, params, id: ++id }) + "\n",
    );
    const { result, error } = JSON.parse((await lines.next()).value);
    if (error || result.isError)
      throw Error(JSON.stringify(error || result.content));
    return result.structuredContent ?? result;
  }
  await rpc("initialize", {
    capabilities: { extensions: { "io.modelcontextprotocol/ui": {} } },
  });
  const call = (args = {}) =>
    rpc("tools/call", {
      name: args.op ? "start_game_thread" : args.action ? "task" : "list_tasks",
      arguments: { project, ...args },
    });
  return { call, child };
}
try {
  mkdirSync(cwd);
  execFileSync("git", ["init", "-q", cwd]);
  execFileSync("git", [
    "-C",
    cwd,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.org",
    "commit",
    "-qm",
    "init",
    "--allow-empty",
  ]);
  if (process.platform === "win32")
    writeFileSync(
      join(home, "codex.cmd"),
      '@"' + process.execPath + '" tests/mock-codex.mjs\r\n',
    );
  else
    writeFileSync(
      join(home, "codex"),
      '#!/bin/sh\nexec "' + process.execPath + '" tests/mock-codex.mjs\n',
      { mode: 0o755 },
    );
  const { child, call } = await client();
  await call({
    op: "configure",
    cwd,
    previous: JSON.stringify({ cwd: "", valid: false, env: "" }),
  });
  for (const title of ["First", "Waiting", "Manual"])
    await call({ action: "add", title });
  const manual = await call({ action: "claim", id: 3, thread: randomUUID() });
  const args = {
    op: "queueStart",
    cwd,
    jobs: [1, 2].map((id) => ({ id, version: 1 })),
    model: "test-6.3-astra",
    parallel: 1,
    limit: 1,
    lowOnly: false,
  };
  await call(args);
  let card;
  for (let i = 0; i < 100; i++) {
    card = (await call()).tasks[0];
    if (card.history.at(-1).note === "Zapisano zmiany w plikach.") break;
    await delay(50);
  }
  assert.equal(card.history.at(-1).note, "Zapisano zmiany w plikach.");
  const folder = card.history[1].note.split(" · ")[0];
  assert(existsSync(folder));
  const other = await client();
  assert(!(await other.call()).tasks[0].interrupted);
  await assert.rejects(other.call(args), /już działa/);
  const exit = once(child, "exit");
  child.kill("SIGKILL");
  await exit;
  const peerQueue = await other.call({ op: "queueStatus" });
  assert(!peerQueue.queue.active);
  assert((await other.call()).tasks[0].interrupted);
  for (let i = 0; i < 2; i++) {
    const c = await client();
    const [first, second, third] = (await c.call()).tasks;
    assert(first.interrupted && !first.key && !first.launchOwner);
    assert.equal(first.status, "In Progress");
    assert.equal(first.thread, card.thread);
    assert.deepEqual(first.history.slice(0, -1), card.history);
    assert.equal(first.history.at(-1).action, "interrupted");
    assert(!third.interrupted && second.status === "To Do");
    const { queue } = await c.call({ op: "queueStatus" });
    assert(!queue.active && queue.stop);
    assert.equal(queue.jobs[1].state, "Wstrzymano po restarcie");
    await assert.rejects(
      c.call({ action: "claim", id: 1, thread: randomUUID() }),
    );
    await assert.rejects(
      c.call({ action: "reopen", id: 1, version: card.history.length }),
    );
    if (i) {
      await c.call({ action: "reopen", id: 1, version: first.history.length });
      assert(!(await c.call()).tasks[0].interrupted);
      await c.call({
        action: "note",
        id: 3,
        key: manual.key,
        note: "Still active",
      });
    }
  }
  assert(existsSync(folder));
  console.log(
    "PASS forced exit, live peer, queue, worktree, private claims and repeated recovery",
  );
} finally {
  for (const child of clients)
    if (child.exitCode === null && !child.signalCode) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
  rmSync(home, { recursive: true, force: true });
}
