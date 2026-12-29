import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, sep } from "node:path";
import { directory } from "./project.mjs";
import { connect } from "./launch.mjs";

const key = (path) =>
  process.platform === "win32" ? path.toLowerCase() : path;
function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    timeout: 3000,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
}
// Resolve linked checkouts to the primary worktree. Keep independent Godot
// projects inside a monorepo distinct, even if a thread started in scripts/.
export function identify(input, cache = new Map()) {
  const path = directory(input);
  let marker = path,
    godot;
  while (true) {
    if (!godot && existsSync(join(marker, "project.godot"))) godot = marker;
    if (existsSync(join(marker, ".git"))) break;
    if (dirname(marker) === marker)
      return { cwd: godot || path, worktree: false };
    marker = dirname(marker);
  }
  if (statSync(join(marker, ".git")).isDirectory()) cache.set(marker, marker);
  if (!cache.has(marker)) {
    const first = git(marker, "worktree", "list", "--porcelain", "-z").split(
      "\0",
    )[0];
    if (!first.startsWith("worktree ")) throw Error("Brak głównego worktree");
    cache.set(marker, directory(first.slice(9)));
  }
  const primary = cache.get(marker);
  return {
    cwd: directory(join(primary, relative(marker, godot || marker))),
    mapped: join(primary, relative(marker, path)),
    worktree: key(marker) !== key(primary),
  };
}

export function matchFolder(db, input, cache = new Map()) {
  const { cwd, worktree, mapped = cwd } = identify(input, cache);
  const bindings = db
    .prepare("SELECT project,cwd FROM folders ORDER BY project")
    .all();
  const bound = bindings
    .filter(
      (x) =>
        key(x.cwd) === key(cwd) ||
        (key(x.cwd).startsWith(key(cwd) + sep) &&
          (key(mapped) === key(x.cwd) ||
            key(mapped).startsWith(key(x.cwd) + sep)) &&
          existsSync(x.cwd)),
    )
    .sort((a, b) => b.cwd.length - a.cwd.length)[0];
  return {
    cwd: bound?.cwd || cwd,
    worktree,
    project: bound?.project || "",
    name: basename(cwd),
  };
}

export function selectProject(db, input, requested) {
  const found = matchFolder(db, input);
  if (found.project && !requested) return found.project;
  if (!found.name || key(found.cwd) === key(homedir()))
    throw Error("Wybierz folder projektu.");
  const base = requested || found.name;
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = db
      .prepare("SELECT project FROM folders WHERE cwd=?")
      .get(found.cwd);
    if (!requested && existing) {
      db.exec("COMMIT");
      return existing.project;
    }
    let name = base;
    const used = db
      .prepare(
        "SELECT project FROM folders UNION SELECT project FROM boards UNION SELECT project FROM decisions UNION SELECT project FROM benchmarks",
      )
      .all()
      .map((row) => row.project.toLowerCase());
    if (!requested)
      for (let i = 2; used.includes(name.toLowerCase()); i++)
        name = base + " (" + i + ")";
    const current = db
      .prepare("SELECT cwd FROM folders WHERE project=?")
      .get(name);
    if (current && key(current.cwd) !== key(found.cwd))
      throw Error(
        "Ta tablica ma już inny folder. Wybierz ustawienia projektu.",
      );
    db.prepare("INSERT OR IGNORE INTO folders VALUES (?,?)").run(
      name,
      found.cwd,
    );
    db.exec("COMMIT");
    return name;
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export async function recent(db, open = connect) {
  const c = open(),
    entries = new Map(),
    roots = new Map(),
    visited = new Set();
  try {
    await c.init();
    let cursor;
    for (let page = 0; page < 10; page++) {
      const result = await c.call("thread/list", {
        limit: 100,
        sortKey: "updated_at",
        modelProviders: [],
        currentAccountOnly: true,
        ...(cursor ? { cursor } : {}),
      });
      for (const { cwd, updatedAt } of result.data) {
        if (!cwd || visited.has(cwd)) continue;
        visited.add(cwd);
        try {
          const item = matchFolder(db, cwd, roots);
          if (!item.name || key(item.cwd) === key(homedir())) continue;
          const id = key(item.cwd);
          if (!entries.has(id)) entries.set(id, { ...item, updatedAt: 0 });
          const row = entries.get(id);
          row.updatedAt = Math.max(row.updatedAt, Number(updatedAt) || 0);
          row.worktree ||= item.worktree;
        } catch {
          /* Deleted or inaccessible local checkout. */
        }
      }
      cursor = result.nextCursor;
      if (!cursor || entries.size >= 60) break;
    }
    return {
      recent: [...entries.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 60),
    };
  } finally {
    c.close();
  }
}
