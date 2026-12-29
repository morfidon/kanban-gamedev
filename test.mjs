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
  assert.equal(
    (await a({ project: "Game", cwd: process.cwd() })).cwd,
    realpathSync(process.cwd()),
  );
  assert.equal((await b({})).cwd, realpathSync(process.cwd()));
  assert.equal((await b({ project: "Other" })).cwd, "");
  const project = "Factory";
  const suggest = {
    project,
    action: "suggest",
    title: "HUD w 720p",
    area: "UI",
    details: "HUD.gd",
    confidence: 92,
    difficulty: 2,
    impact: "high",
    risk: "low",
  };
  assert.equal((await a(suggest)).tasks[0].status, "Inbox");
  assert.equal((await b({ ...suggest, title: "HUD w 720p!" })).isError, true);
  assert.equal(
    (await b({ action: "claim", id: 1, project, thread })).isError,
    true,
  );
  await a({ action: "accept", project, id: 1 });
  const owner = await a({ project, id: 1, action: "claim", thread });
  await a({
    project,
    action: "add",
    title: "Panel",
    files: "ui/HUD.gd",
    feature: "Panel",
  });
  assert.equal(
    (await b({ project, id: 2, action: "claim", thread })).isError,
    true,
  );
  assert.equal((await b({ project })).tasks[1].conflicts.length, 1);
  await a({
    project,
    id: 1,
    action: "review",
    note: "Sprawdź wygląd",
    key: owner.key,
  });
  const question = (await b({ project })).tasks[0].checks[0];
  assert.equal(question.area, "UI");
  await a({ project, action: "measure", id: 1, scenario: "factory", fps: 77 });
  assert.equal((await b({ project })).benchmarks[0].fps, 77);
  assert.equal((await b({ project: "Inna" })).benchmarks.length, 0);
  assert.equal(
    (await a({ project, action: "measure", scenario: "x", fps: -1 })).isError,
    true,
  );
  console.log(
    "PASS Inbox, deduplication, file conflicts, contextual checks, benchmark isolation",
  );
  const thought = { project: "Ideas", id: 1 };
  await a({
    project: "Ideas",
    action: "idea",
    title: "Planeta na niebie",
    auto: false,
  });
  assert.equal(
    (await b({ project: "Ideas", action: "claim", thread })).isError,
    true,
  );
  assert.equal(
    (await a({ ...thought, action: "expandIdea", source: 1 })).isError,
    true,
  );
  await b({ ...thought, action: "categorize", area: "Eksploracja" });
  assert.equal(
    (await a({ ...thought, action: "promote", version: 1 })).isError,
    true,
  );
  await a({ ...thought, action: "archiveIdea" });
  assert.equal((await b({ ...thought, action: "promote" })).isError, true);
  await a({ ...thought, action: "restoreIdea" });
  await a({ ...thought, action: "promote" });
  const promoted = (await b({ project: "Ideas" })).tasks[0];
  assert.equal(promoted.status, "To Do");
  assert.equal(promoted.area, "Eksploracja");
  assert.equal(promoted.title, promoted.original);
  const revision = promoted.history.length;
  assert.equal(
    (await a({ ...thought, action: "undo", version: revision - 1 })).isError,
    true,
  );
  await a({ ...thought, action: "undo", version: revision });
  assert.equal((await a({ project: "Ideas" })).tasks[0].status, "Idea");
  await a({ ...thought, action: "promote" });
  const claimed = await a({ ...thought, action: "claim", thread });
  assert.equal(
    (await b({ ...thought, action: "undo", version: revision + 3 })).isError,
    true,
  );
  await a({ ...thought, action: "complete", key: claimed.key, note: "Done" });
  await a({ ...thought, action: "release", note: "0.626" });
  assert.equal((await b({ project: "Ideas" })).tasks[0].release, "0.626");
  const { makeIdeas, cleanVariants, assess } =
    await import("./plugins/codex-tasks/ideas.mjs");
  const assessment = assess({ partner: 9, similar: [2, 2, 3, 7] }, [
    { id: 2 },
    { id: 3 },
  ]);
  assert.deepEqual(assessment.similar, [2, 3]);
  assert.equal(assessment.partner, 0);
  assert.throws(() => cleanVariants([{}]));
  const classified = [];
  const schedule = makeIdeas(
    () => ({
      tasks: [1, 2].map((id) => ({
        id,
        title: "Test",
        status: "Idea",
        history: [{}],
        pendingAI: "sort",
      })),
    }),
    (r) => classified.push(r),
    async () => ({
      categories: [
        { id: 1, area: "Audio" },
        { id: 2, area: "Bogus" },
      ],
    }),
  );
  schedule("Ideas");
  await new Promise((resolve) => setTimeout(resolve, 650));
  assert.equal(classified[0].area, "Audio");
  assert.equal(classified[1].failed, true);
  console.log(
    "PASS ideas, claim isolation, stale revisions, archive, promotion, classification",
  );
  const ten = Array.from({ length: 10 }, client);
  const shared = { project: "Parallel", action: "add", title: "Transport" };
  const created = await Promise.all(ten.map((f) => f(shared)));
  assert.equal(created.filter((x) => !x.isError).length, 1);
  for (let n = 1; n < 10; n++) await a({ ...shared, title: "Huta " + n });
  const assigned = await Promise.all(
    ten.map((f) =>
      f({ project: shared.project, action: "claim", thread: randomUUID() }),
    ),
  );
  assert.deepEqual(
    new Set(assigned.map((x) => x.selected)),
    new Set(Array.from({ length: 10 }, (_, i) => i + 1)),
  );
  const { selected: cardId, key: reservation } = assigned[0];
  const card = { project: shared.project, id: cardId };
  assert.equal((await a({ ...card, action: "reopen" })).isError, true);
  assert.equal((await a({ ...card, action: "link", thread })).isError, true);
  const repeated = { ...card, key: reservation, action: "note", note: "Test" };
  await a(repeated);
  const next = await a(repeated);
  assert.equal(next.tasks[0].history.length, 3);
  assert.equal(
    (await b({ ...card, action: "reopen", version: 2 })).isError,
    true,
  );
  assert.equal(
    (await b({ ...card, action: "reopen", version: 3 })).tasks[0].status,
    "To Do",
  );
  assert.equal((await a(repeated)).isError, true);
  assert.equal(
    (await a({ ...shared, title: "Huta", depends: [1, 1] })).isError,
    true,
  );
  console.log(
    "PASS ten independent MCP writers, duplicate prevention, stale claims and note retries",
  );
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

import { launch, connect } from "./plugins/codex-tasks/launch.mjs";
const mock = () => connect("tests/mock-codex.mjs");
const args = {
  project: "Game",
  op: "start",
  id: 1,
  version: 1,
  cwd: process.cwd(),
  model: "test-6.3-astra",
  effort: "low",
  extra: "test",
};
const events = [];
const run = (a) => {
  if (!a.action)
    return {
      tasks: [
        {
          id: 1,
          status: "To Do",
          history: [{}],
          title: "Check",
          details: "test",
          area: "QA",
        },
      ],
    };
  events.push(a);
  return { key: "private" };
};
await assert.rejects(
  launch({ ...args, effort: "bad" }, run, mock),
  /Niedostępny/,
);
assert.equal(events.length, 0);
const r = await launch(args, run, mock);
for (let i = 0; i < 100 && events.length < 4; i++)
  await new Promise((resolve) => setTimeout(resolve, 20));
assert.equal(events[0].thread, r.thread);
assert.equal(events[1].note, "Checking save");
assert.equal(events[2].changed, 1);
assert.equal(events[3].action, "complete");
assert.equal(events[3].key, "private");
assert.equal(events[3].note, "Test OK");
console.log("PASS mock Codex thread, model validation and status");

import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, realpathSync } from "node:fs";
const tmp = realpathSync(mkdtempSync(join(tmpdir(), "game test ")));
try {
  const repo = join(tmp, "factory");
  const cwd = join(repo, "game");
  mkdirSync(cwd, { recursive: true });
  const git = (path, ...args) =>
    execFileSync("git", ["-C", path, ...args], { encoding: "utf8" }).trim();
  git(repo, "init", "-b", "feature");
  const file = join(cwd, "project.godot");
  writeFileSync(file, "saved");
  git(repo, "add", ".");
  git(
    repo,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "-qm",
    "fixture",
  );
  writeFileSync(file, "local");
  events.length = 0;
  const job = await launch(
    { ...args, cwd, worktree: true, persistent: true },
    run,
    mock,
  );
  assert.match(job.branch, /^kanban\/task-1-/);
  assert.equal(git(job.folder, "branch", "--show-current"), job.branch);
  assert.equal(git(repo, "branch", "--show-current"), "feature");
  assert.equal(
    readFileSync(join(job.folder, "project.godot"), "utf8"),
    "saved",
  );
  assert.equal(readFileSync(file, "utf8"), "local");
  for (let i = 0; i < 100 && events.length < 4; i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(events[3].action, "complete");
  assert.equal(events[3].note, "Test OK");
  console.log("PASS real isolated Git checkout and simulated multi-turn goal");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

import { queue } from "./plugins/codex-tasks/queue.mjs";
import { importReport } from "./plugins/codex-tasks/report.mjs";
import { audit } from "./plugins/codex-tasks/audit.mjs";
const cards = Array.from({ length: 5 }, (_, i) => ({
  id: i + 1,
  status: "To Do",
  history: [],
  depends: [],
  risk: "low",
}));
const config = {
  project: "test",
  op: "queueStart",
  parallel: 2,
  limit: 1,
  jobs: cards.map((t) => ({ id: t.id, version: 0 })),
};
let active = 0,
  peak = 0;
const { queue: q } = queue(
  config,
  () => ({ tasks: cards }),
  async (job, run, open, done) => {
    assert(job.worktree);
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 10));
    active--;
    done(job.id === 1 ? "block" : "review");
  },
);
while (q.active) await new Promise((r) => setTimeout(r, 10));
assert.equal(peak, 2);
assert.equal(q.jobs.filter((x) => x.state === "Pominięto").length, 3);
const media = mkdtempSync(join(tmpdir(), "media-"));
try {
  const claim = { thread: randomUUID(), id: 1, project: "Test" };
  const dir = join(media, ".kanban-captures", claim.thread);
  mkdirSync(dir, { recursive: true });
  for (const file of ["before", "after"])
    writeFileSync(join(dir, file + ".png"), readFileSync("preview.png"));
  const parsed = [];
  assert.deepEqual(
    importReport(
      (o) => parsed.push(o),
      claim,
      media,
      'BENCH {"scenario":"example","fps":60}',
    ),
    [],
  );
  assert.equal(parsed[0].action, "pair");
  assert.equal(parsed[1].fps, 60);
} finally {
  rmSync(media, { recursive: true, force: true });
}
if (process.env.TEST_GIT_AUDIT) assert.match(audit(process.cwd(), 1), /TODO/);
console.log("PASS batch cutoff, capture and measurement import, history audit");

import { DatabaseSync } from "node:sqlite";
import { selectProject, recent } from "./plugins/codex-tasks/recent.mjs";
const fixtures = realpathSync(mkdtempSync(join(tmpdir(), "recent-")));
const memory = new DatabaseSync(":memory:");
try {
  for (const table of ["boards", "decisions", "benchmarks"])
    memory.exec("CREATE TABLE " + table + "(project TEXT)");
  memory.exec("CREATE TABLE folders(project TEXT PRIMARY KEY, cwd TEXT)");
  const main = join(fixtures, "one", "Game"),
    linked = join(fixtures, "linked"),
    other = join(fixtures, "two", "Game");
  mkdirSync(main, { recursive: true });
  mkdirSync(other, { recursive: true });
  const git = (...args) =>
    execFileSync("git", ["-C", main, ...args], { stdio: "pipe" });
  git("init", "-b", "dev");
  git(
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.com",
    "commit",
    "--allow-empty",
    "-m",
    "init",
  );
  git("worktree", "add", "-b", "testing", linked);
  assert.equal(selectProject(memory, linked), "Game");
  assert.equal(selectProject(memory, main), "Game");
  assert.equal(selectProject(memory, other), "Game (2)");
  assert.throws(() => selectProject(memory, other, "Game"));
  assert.equal(
    memory.prepare("SELECT cwd FROM folders WHERE project='Game'").get().cwd,
    main,
  );
  const pages = [
    {
      data: [
        { cwd: linked, updatedAt: 30 },
        { cwd: join(fixtures, "deleted"), updatedAt: 26 },
      ],
      nextCursor: "two",
    },
    {
      data: [
        { cwd: other, updatedAt: 20 },
        { cwd: main, updatedAt: 10 },
      ],
    },
  ];
  const { recent: items } = await recent(memory, () => ({
    init: async () => {},
    close() {},
    call: async (method, options) => {
      assert.equal(method, "thread/list");
      if (pages.length === 1) assert.equal(options.cursor, "two");
      return pages.shift();
    },
  }));
  assert.deepEqual(
    items.map((i) => [i.project, i.updatedAt]),
    [
      ["Game", 30],
      ["Game (2)", 20],
    ],
  );
  mkdirSync(join(main, "child"));
  writeFileSync(join(main, "child", "project.godot"), "");
  assert.equal(selectProject(memory, join(main, "child")), "child");
  console.log(
    "PASS recent projects, pagination, missing folders, worktrees, collisions and Godot subprojects",
  );
} finally {
  memory.close();
  rmSync(fixtures, { recursive: true, force: true });
}
