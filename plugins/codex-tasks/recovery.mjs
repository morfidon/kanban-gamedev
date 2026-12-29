import { hostname } from "node:os";
import { randomUUID } from "node:crypto";

// Only launchers owned by this application are tracked. A private MCP
// reservation can outlive the process that originally handed out its key.
export const owner = {
  pid: process.pid,
  host: hostname(),
  session: randomUUID(),
};
function gone(previous) {
  if (
    !previous ||
    previous.host !== owner.host ||
    !Number.isSafeInteger(previous.pid) ||
    previous.pid <= 0
  )
    return false;
  if (previous.pid === process.pid) return previous.session !== owner.session;
  try {
    process.kill(previous.pid, 0);
    return false;
  } catch (error) {
    return error.code === "ESRCH";
  }
}

export function recover(db, store) {
  const candidates = store
    .sql("SELECT project,id,data FROM cards WHERE status='In Progress'")
    .all();
  for (const { project, id, data } of candidates) {
    const old = JSON.parse(data);
    if (!gone(old.launchOwner) || old.cloudId) continue;
    db.exec("BEGIN IMMEDIATE");
    try {
      const t = store.card(project, id);
      if (
        t?.status === "In Progress" &&
        t.key === old.key &&
        t.launchOwner?.session === old.launchOwner.session &&
        !t.cloudId
      ) {
        const note = t.thread
          ? "Utracono połączenie z lokalnym wątkiem. Sprawdź wątek i pliki przed zwolnieniem rezerwacji."
          : "Przerwano wysyłanie do Cloud. Sprawdź w Cloud, czy zadanie już istnieje.";
        delete t.launchOwner;
        t.interrupted = true;
        const before = t.history.length;
        t.history.push({
          action: "interrupted",
          status: t.status,
          at: new Date().toISOString(),
          thread: t.thread,
          agent: "Kanban",
          note,
        });
        store.save(project, t, before, t.status);
      }
      db.exec("COMMIT");
    } catch (e) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw e;
    }
  }
}

export function queueJournal(db, store) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS queue_state(project TEXT PRIMARY KEY, session TEXT, data TEXT NOT NULL, stopped INTEGER NOT NULL)",
  );
  const read = store.sql(
    "SELECT data,stopped FROM queue_state WHERE project=?",
  );
  function get(project) {
    const row = read.get(project);
    if (!row) return;
    const { launcher, ...q } = JSON.parse(row.data);
    q.stop = !!row.stopped;
    if (q.active && gone(launcher)) {
      q.active = false;
      q.stop = true;
      for (const job of q.jobs) {
        if (job.state === "Czeka") job.state = "Wstrzymano po restarcie";
        else if (job.state === "Pracuje") {
          const t = store.card(project, job.id);
          job.state = t?.interrupted
            ? "Sprawdź wątek"
            : t?.status === "To Do"
              ? "Sprawdź przed startem"
              : (t?.status ?? "Sprawdź kartę");
        }
      }
      store
        .sql(
          "UPDATE queue_state SET data=?,stopped=1 WHERE project=? AND data=?",
        )
        .run(JSON.stringify(q), project, row.data);
    }
    return q;
  }
  return {
    get,
    begin(project, q) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (get(project)?.active) throw Error("Kolejka już działa.");
        store
          .sql("INSERT OR REPLACE INTO queue_state VALUES(?,?,?,0)")
          .run(
            project,
            owner.session,
            JSON.stringify({ ...q, launcher: owner }),
          );
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    save(project, q) {
      const row = store
        .sql(
          "UPDATE queue_state SET data=? WHERE project=? AND session=? RETURNING stopped",
        )
        .get(JSON.stringify({ ...q, launcher: owner }), project, owner.session);
      if (!row || row.stopped) q.stop = true;
    },
    stop(project) {
      store
        .sql("UPDATE queue_state SET stopped=1 WHERE project=?")
        .run(project);
    },
  };
}
