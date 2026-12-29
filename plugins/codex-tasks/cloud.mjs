import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
const exec = promisify(execFile);
export function cli() {
  if (process.env.CODEX_TASKS_CLI) return [process.env.CODEX_TASKS_CLI];
  if (process.platform !== "win32") return ["codex"];
  const paths = execFileSync("where.exe", ["codex"], {
    encoding: "utf8",
    windowsHide: true,
  })
    .trim()
    .split(/\r?\n/);
  for (const file of paths) {
    if (/\.exe$/i.test(file)) return [file];
    const js = join(
      dirname(file),
      "node_modules",
      "@openai",
      "codex",
      "bin",
      "codex.js",
    );
    if (existsSync(js)) return [process.execPath, js];
  }
  throw Error("Ustaw CODEX_TASKS_CLI na ścieżkę do codex.exe.");
}
export function branchOf(cwd) {
  try {
    return execFileSync("git", ["-C", cwd, "branch", "--show-current"], {
      windowsHide: true,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}
async function cloud(...args) {
  const [exe, ...prefix] = cli();
  try {
    return (
      await exec(exe, [...prefix, "cloud", ...args], {
        windowsHide: true,
        timeout: 45000,
        maxBuffer: 3000000,
      })
    ).stdout;
  } catch (e) {
    throw Error(
      e.stderr?.trim().slice(-500) ||
        "Brak odpowiedzi Codex Cloud. Sprawdź konto i listę zadań przed ponowieniem.",
    );
  }
}
export async function submit(env, branch, text) {
  if (!/^[a-zA-Z0-9_-]+$/.test(env) || !branch || branch.startsWith("-"))
    throw Error("Sprawdź ID środowiska i gałąź.");
  const output = await cloud(
    "exec",
    "--env",
    env,
    "--branch",
    branch,
    "--",
    text,
  );
  const id = output.match(/\btask_[A-Za-z0-9_-]+/)?.[0];
  if (!id)
    throw Error(
      "Nie rozpoznano ID. Sprawdź listę Codex Cloud przed ponowieniem.",
    );
  return id;
}
export async function status(id) {
  const text = await cloud("status", id);
  const state = text
    .match(
      /(?:status\s*[:=]\s*|^\s*\[?)(ready|completed|failed|cancelled|canceled|error|blocked|pending|running|in_progress)\b/im,
    )?.[1]
    ?.toLowerCase();
  if (["ready", "completed"].includes(state)) return "review";
  if (["failed", "cancelled", "canceled", "error", "blocked"].includes(state))
    return "block";
  return "note";
}
