const queues = new Map();
export function queue(a, run, launch) {
  const { project } = a;
  let q = queues.get(project);
  if (a.op === "queueStop" && q) q.stop = true;
  if (a.op !== "queueStart") return { queue: q ?? null };
  if (q?.active) throw Error("Kolejka już działa.");
  const { jobs, parallel, limit, lowOnly, cwd, model, effort, decisions } = a;
  if (
    !Array.isArray(jobs) ||
    !jobs.length ||
    jobs.length > 15 ||
    ![1, 2].includes(parallel) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 15
  )
    throw Error("Wybierz 1–15 zadań oraz limity.");
  const { tasks } = run({ project });
  const seen = new Set();
  const selected = jobs.map(({ id, version }) => {
    const t = tasks.find((t) => t.id === id);
    if (
      !t ||
      t.audit ||
      t.status !== "To Do" ||
      t.history.length !== version ||
      seen.has(id) ||
      (lowOnly !== false && t.risk !== "low") ||
      t.depends.some(
        (i) => tasks.find((x) => x.id === i)?.status !== "Completed",
      )
    )
      throw Error("Niedostępna karta #" + id);
    seen.add(id);
    return { id, version, state: "Czeka" };
  });
  q = { active: true, stop: false, failed: 0, jobs: selected };
  queues.set(project, q);
  async function worker() {
    while (!q.stop && q.failed < limit) {
      const job = selected.find((x) => x.state === "Czeka");
      if (!job) return;
      job.state = "Pracuje";
      try {
        let resolve;
        const completed = new Promise((r) => (resolve = r));
        await launch(
          {
            project,
            id: job.id,
            version: job.version,
            model,
            effort,
            decisions,
            cwd,
            worktree: true,
            batch: true,
            extra: "Bez commitów i scalania. Pozostaw zmiany w worktree.",
          },
          run,
          undefined,
          resolve,
        );
        const action = await completed;
        job.state = action === "block" ? "Blocked" : "Review";
        if (action === "block") q.failed++;
      } catch (e) {
        job.state = e.message;
        q.failed++;
      }
    }
  }
  Promise.all(Array.from({ length: parallel }, worker)).finally(() => {
    q.active = false;
    for (const x of selected) if (x.state === "Czeka") x.state = "Pominięto";
  });
  return { queue: q };
}
