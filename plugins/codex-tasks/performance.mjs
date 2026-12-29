import { revision } from "./media.mjs";
export function history(db, project) {
  return db
    .prepare(
      "SELECT data FROM benchmarks WHERE project=? ORDER BY rowid DESC LIMIT 200",
    )
    .all(project)
    .map((row) => JSON.parse(row.data));
}
export function measure(db, a, cwd, tasks) {
  const { scenario, id, project } = a;
  if (!scenario?.trim() || (id && !tasks.some((t) => t.id === id)))
    throw Error("Podaj scenariusz i poprawny numer karty.");
  const point = {
    scenario: scenario.trim(),
    id,
    at: new Date().toISOString(),
    commit: a.commit?.trim() || revision(cwd),
  };
  let any = false;
  for (const metric of ["fps", "low", "ram", "draw"]) {
    if (a[metric] == null) continue;
    if (
      typeof a[metric] !== "number" ||
      !Number.isFinite(a[metric]) ||
      a[metric] < 0
    )
      throw Error("Błędny pomiar " + metric);
    point[metric] = a[metric];
    any = true;
  }
  if (!any) throw Error("Podaj co najmniej jeden wynik.");
  db.prepare("INSERT INTO benchmarks VALUES (?,?)").run(
    project,
    JSON.stringify(point),
  );
  return point;
}
