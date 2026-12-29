import { readFileSync, realpathSync, lstatSync, existsSync } from "node:fs";
import { join, relative, sep, isAbsolute } from "node:path";
import { revision } from "./media.mjs";

// Accept only the two expected images in this launch's own directory.
export function importReport(run, claim, folder, note) {
  const warnings = [];
  const dir = join(folder, ".kanban-captures", claim.thread);
  function capture(name) {
    const path = join(dir, name + ".png");
    const rel = relative(folder, realpathSync(path));
    const info = lstatSync(path);
    if (
      isAbsolute(rel) ||
      rel.startsWith(".." + sep) ||
      !info.isFile() ||
      info.size > 8000000
    )
      throw Error("Nieprawidłowy zrzut");
    return readFileSync(path, "base64");
  }
  if (existsSync(dir)) {
    try {
      run({
        ...claim,
        action: "pair",
        before: capture("before"),
        after: capture("after"),
      });
    } catch {
      warnings.push("Sprawdź parę zrzutów w " + dir);
    }
  }
  for (const line of note
    .split("\n")
    .filter((l) => l.startsWith("BENCH "))
    .slice(0, 5)) {
    try {
      const { scenario, fps, low, ram, draw } = JSON.parse(line.slice(6));
      run({
        action: "measure",
        id: claim.id,
        project: claim.project,
        scenario,
        fps,
        low,
        ram,
        draw,
        commit: revision(folder),
      });
    } catch {
      warnings.push("Nie udało się zapisać pomiaru.");
    }
  }
  return warnings;
}
