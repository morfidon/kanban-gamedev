import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { chmodSync } from "node:fs";

export function storage(db, path) {
  const cache = new Map();
  function sql(text) {
    if (!cache.has(text)) cache.set(text, db.prepare(text));
    return cache.get(text);
  }
  const decode = (row) => JSON.parse(row.data);
  function card(project, id) {
    const row = sql("SELECT data FROM cards WHERE project=? AND id=?").get(
      project,
      id,
    );
    if (!row) return;
    return {
      ...decode(row),
      history: sql(
        "SELECT data FROM events WHERE project=? AND id=? ORDER BY seq",
      )
        .all(project, id)
        .map(decode),
    };
  }
  function list(project, since = -1, lazy = false) {
    if (since < 0 && lazy) {
      // Events use contiguous, one-based sequence numbers. Seek to the tail
      // for completed cards, including releases added after approval.
      const rows = [];
      const query = sql(`SELECT c.data,
        CASE WHEN c.status='Completed' THEN (
          SELECT seq FROM events WHERE project=c.project AND id=c.id ORDER BY seq DESC LIMIT 1
        ) END AS n,
        CASE WHEN c.status='Completed' THEN coalesce((
          SELECT data FROM events WHERE project=c.project AND id=c.id
          AND json_extract(data,'$.action') IN ('approve','complete') ORDER BY seq DESC LIMIT 1
        ),(SELECT data FROM events WHERE project=c.project AND id=c.id ORDER BY seq DESC LIMIT 1))
        ELSE (SELECT '['||group_concat(data,',' ORDER BY seq)||']' FROM events WHERE project=c.project AND id=c.id)
        END AS stream FROM cards c WHERE c.project=? ORDER BY c.id`);
      for (const row of query.iterate(project)) {
        const t = decode(row);
        t.history = !row.stream
          ? []
          : row.n
            ? [JSON.parse(row.stream)]
            : JSON.parse(row.stream);
        if (row.n > 1) t.eventCount = row.n;
        rows.push(t);
      }
      return rows;
    }
    if (since < 0) {
      // Aggregate encoded JSON once instead of crossing the SQLite/JS boundary per event.
      const rows = JSON.parse(
        sql(
          "SELECT '['||coalesce(group_concat(data,',' ORDER BY id),'')||']' AS data FROM cards WHERE project=?",
        ).get(project).data,
      );
      const streams = sql(
        "SELECT id,'['||group_concat(data,',' ORDER BY seq)||']' AS data FROM events WHERE project=? GROUP BY id",
      ).all(project);
      const map = new Map(streams.map((r) => [r.id, r.data]));
      for (const row of rows) row.history = JSON.parse(map.get(row.id) || "[]");
      return rows;
    }
    const rows = sql(
      "SELECT data FROM cards WHERE project=? AND rev>? ORDER BY id",
    )
      .all(project, since)
      .map((row) => ({ ...decode(row), history: [] }));
    const byId = new Map(rows.map((t) => [t.id, t]));
    const events = sql(
      "SELECT id,data FROM events WHERE project=? AND id IN (SELECT id FROM cards WHERE project=? AND rev>?) ORDER BY id,seq",
    ).iterate(project, project, since);
    for (const row of events) byId.get(row.id).history.push(decode(row));
    return rows;
  }
  function insert(project, t, rev, from) {
    const { history, ...body } = t;
    sql(
      "INSERT INTO cards(project,id,data,rev) VALUES(?,?,?,?) ON CONFLICT(project,id) DO UPDATE SET data=excluded.data,rev=excluded.rev",
    ).run(project, t.id, JSON.stringify(body), rev);
    const add = sql("INSERT INTO events VALUES(?,?,?,?)");
    for (let i = from; i < history.length; i++)
      add.run(project, t.id, i + 1, JSON.stringify(history[i]));
  }
  function save(project, t, previousLength, oldStatus) {
    const affected =
      oldStatus !== t.status &&
      (oldStatus === "In Progress" || t.status === "In Progress");
    sql("INSERT OR IGNORE INTO boards(project) VALUES(?)").run(project);
    const { rev } = sql(
      "UPDATE boards SET rev=rev+1,locks=CASE WHEN ? THEN rev+1 ELSE locks END WHERE project=? RETURNING rev",
    ).get(+affected, project);
    insert(project, t, rev, previousLength);
  }
  function candidates(project, action, id, source) {
    if (action === "claim" && id == null)
      return sql(
        "SELECT data FROM cards WHERE project=? AND status='To Do' ORDER BY priority,id",
      )
        .all(project)
        .map(decode);
    if (action === "add" && !source)
      return sql(
        "SELECT data FROM cards WHERE project=? AND status IN ('To Do','In Progress','Blocked','Review') ORDER BY id",
      )
        .all(project)
        .map(decode);
    if (action === "add" || action === "suggest" || action === "undo")
      return sql("SELECT data FROM cards WHERE project=? ORDER BY id")
        .all(project)
        .map(decode);
    return [];
  }
  function active(project) {
    return sql(
      "SELECT data FROM cards WHERE project=? AND status='In Progress' ORDER BY id",
    )
      .all(project)
      .map(decode)
      .filter((t) => !t.isolated);
  }
  function migrate() {
    db.exec("PRAGMA busy_timeout=30000;BEGIN IMMEDIATE");
    try {
      const fields = db.prepare("PRAGMA table_info(boards)").all();
      if (fields.some((c) => c.name === "rev")) {
        db.exec("COMMIT");
        return;
      }
      if (fields.length && !fields.some((c) => c.name === "data"))
        throw Error("Nieznany format tablicy.");
      if (fields.length) {
        // Reserve the writer lock while a separate connection takes a consistent
        // SQLite backup, including media, folders, measurements and pending work.
        const backup = path + ".pre-0.11-" + randomUUID() + ".db";
        const reader = new DatabaseSync(path);
        try {
          reader.prepare("VACUUM INTO ?").run(backup);
        } finally {
          reader.close();
        }
        chmodSync(backup, 0o600);
        const verify = new DatabaseSync(backup, { readOnly: true });
        try {
          if (
            verify.prepare("PRAGMA integrity_check").get().integrity_check !==
            "ok"
          )
            throw Error("Uszkodzona kopia bazy.");
        } finally {
          verify.close();
        }
        db.exec("ALTER TABLE boards RENAME TO old_boards");
      }
      db.exec(`CREATE TABLE boards(project TEXT PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 0,locks INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE cards(project TEXT NOT NULL,id INTEGER NOT NULL,data TEXT NOT NULL,rev INTEGER NOT NULL,
 status TEXT GENERATED ALWAYS AS (json_extract(data,'$.status')) STORED,
 priority INTEGER GENERATED ALWAYS AS (json_extract(data,'$.priority')) STORED,
 PRIMARY KEY(project,id)) WITHOUT ROWID;
 CREATE INDEX by_status ON cards(project,status,priority,id);
 CREATE INDEX by_rev ON cards(project,rev);
 CREATE TABLE events(project TEXT NOT NULL,id INTEGER NOT NULL,seq INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(project,id,seq)) WITHOUT ROWID;`);
      if (fields.length) {
        for (const { project, data } of db
          .prepare("SELECT project,data FROM old_boards")
          .iterate()) {
          const original = JSON.parse(data);
          if (!Array.isArray(original)) throw Error("Niepoprawna tablica");
          sql("INSERT INTO boards(project) VALUES(?)").run(project);
          for (const t of original) {
            if (
              !Number.isSafeInteger(t.id) ||
              t.id < 1 ||
              !Array.isArray(t.history)
            )
              throw Error("Niepoprawna karta");
            insert(project, t, 0, 0);
          }
          if (!isDeepStrictEqual(original, list(project)))
            throw Error("Błąd weryfikacji migracji");
        }
        db.exec("DROP TABLE old_boards");
      }
      db.exec("COMMIT");
    } catch (e) {
      if (db.isTransaction) db.exec("ROLLBACK");
      throw e;
    }
  }
  migrate();
  db.exec("PRAGMA busy_timeout=8000");
  return { sql, list, card, active, candidates, save };
}
