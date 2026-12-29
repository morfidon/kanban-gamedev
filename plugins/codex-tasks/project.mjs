import { execFileSync } from "node:child_process";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { realpathSync, statSync } from "node:fs";
import { randomUUID } from "node:crypto";

export function directory(path) {
  if (
    typeof path !== "string" ||
    !isAbsolute(path) ||
    !statSync(path, { throwIfNoEntry: false })?.isDirectory()
  )
    throw Error("Podaj pełną ścieżkę istniejącego folderu gry.");
  return realpathSync(path);
}
export function checkout(cwd, id) {
  const git = (...args) =>
    execFileSync("git", ["-C", cwd, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    }).trim();
  let root, head;
  try {
    root = realpathSync(git("rev-parse", "--show-toplevel"));
    head = git("rev-parse", "--verify", "HEAD");
  } catch {
    throw Error(
      "Worktree wymaga Git oraz repozytorium z co najmniej jednym commitem.",
    );
  }
  const name = "task-" + id + "-" + randomUUID().slice(0, 8);
  const branch = "kanban/" + name;
  const path = join(dirname(root), basename(root) + "-worktrees", name);
  try {
    git("worktree", "add", "-b", branch, path, head);
    return { folder: directory(join(path, relative(root, cwd))), branch, head };
  } catch (e) {
    throw Error("Sprawdź worktree " + path + " · " + (e.stderr || e.message));
  }
}
