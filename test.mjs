import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const home = mkdtempSync(join(tmpdir(), "tasks-"));
const clients = [];
function client() {
  const p = spawn(process.execPath, ["plugins/codex-tasks/tasks.mjs"], {
    env: { ...process.env, TASK_HOME: home },
  });
  clients.push(p);
  const lines = createInterface({ input: p.stdout })[Symbol.asyncIterator]();
  let id = 0;
  return async (args, method = "tools/call") => {
    p.stdin.write(
      JSON.stringify({
        jsonrpc: "2.0",
        id: ++id,
        method,
        params:
          method === "tools/call"
            ? { name: args.action ? "task" : "board", arguments: args }
            : args,
      }) + "\n",
    );
    const r = JSON.parse((await lines.next()).value).result;
    return r.structuredContent ?? r;
  };
}
try {
  const a = client(),
    b = client(),
    thread = randomUUID();
  assert.equal((await a({}, "initialize")).serverInfo.name, "codex-tasks");
  const board = (await a({}, "tools/list")).tools[0];
  assert.equal(board._meta["openai/ui"].entrypoints[0].type, "global");
  assert.match(
    (await a({ uri: board._meta.ui.resourceUri }, "resources/read")).contents[0]
      .text,
    /Otwórz wątek/,
  );
  await a({ action: "add", title: "Huta" });
  await a({ action: "add", title: "Transport", depends: [1], priority: 0 });
  assert.equal((await a({ project: "Inna" })).tasks.length, 0);
  const results = await Promise.all(
    [a, b].map((f) => f({ action: "claim", thread })),
  );
  assert.equal(results.filter((x) => x.isError).length, 1);
  const { key, selected } = results.find((x) => x.key);
  assert.equal(selected, 1);
  const complete = { action: "complete", id: 1, note: "Test OK" };
  assert.equal((await b(complete)).isError, true);
  assert.equal((await a({ ...complete, key })).tasks[0].status, "Completed");
  const c = client();
  assert.equal((await c({})).tasks[0].thread, thread);
  const second = await c({ action: "claim", thread });
  assert.equal(second.selected, 2);
  await c({ action: "block", id: 2, key: second.key, note: "Brak modelu" });
  await a({ action: "reopen", id: 2 });
  const again = await a({ action: "claim", thread });
  assert.equal(
    (await a({ ...complete, id: 2, key: second.key })).isError,
    true,
  );
  await a({ action: "review", id: 2, key: again.key, note: "Do oceny" });
  assert.equal(
    (await a({ action: "approve", id: 2 })).tasks[0].status,
    "Completed",
  );
  console.log(
    "PASS MCP, concurrency, dependencies, storage, threads, recovery, review",
  );
} finally {
  for (const p of clients) p.stdin.end();
  await Promise.all(clients.map((p) => new Promise((r) => p.once("close", r))));
  rmSync(home, { recursive: true });
}
