import assert from "node:assert/strict";
import { storage } from "../plugins/codex-tasks/store.mjs";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
for (const broken of [false, true]) {
  const dir = mkdtempSync(join(tmpdir(), "upgrade-")),
    path = join(dir, "tasks.db");
  const db = new DatabaseSync(path);
  try {
    db.exec(
      "CREATE TABLE boards(project TEXT PRIMARY KEY,data TEXT NOT NULL); CREATE TABLE media(id TEXT,content BLOB);INSERT INTO media VALUES('abc',X'0001')",
    );
    const rows = [
      {
        id: 1,
        title: "Taśma",
        key: "test",
        status: "In Progress",
        priority: 1,
        history: [{ action: "claim" }, { note: "a,b" }],
        undo: { title: "X" },
      },
    ];
    const add = db.prepare("INSERT INTO boards VALUES(?,?)");
    add.run("Game", JSON.stringify(rows));
    add.run("Other", broken ? "[{}]" : "[]");
    if (broken) {
      assert.throws(() => storage(db, path));
      assert.equal(
        db.prepare("SELECT data FROM boards WHERE project='Other'").get().data,
        "[{}]",
      );
      assert.equal(
        db
          .prepare("SELECT count(*) n FROM sqlite_master WHERE name='cards'")
          .get().n,
        0,
      );
    } else {
      const s = storage(db, path);
      assert.deepEqual(s.list("Game"), rows);
      assert.deepEqual(s.list("Other"), []);
      assert.deepEqual(storage(db, path).card("Game", 1), rows[0]);
      const backups = readdirSync(dir).filter((f) => f.includes("pre-0.11"));
      assert.equal(backups.length, 1);
      const backup = new DatabaseSync(join(dir, backups[0]), {
        readOnly: true,
      });
      assert.deepEqual(
        JSON.parse(
          backup.prepare("SELECT data FROM boards WHERE project='Game'").get()
            .data,
        ),
        rows,
      );
      assert.equal(
        backup.prepare("SELECT hex(content) v FROM media").get().v,
        "0001",
      );
      backup.close();
    }
  } finally {
    db.close();
    rmSync(dir, { recursive: true });
  }
}
console.log("PASS migration, backup, second start, transactional rollback");
