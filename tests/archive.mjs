import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { storage } from "../plugins/codex-tasks/store.mjs";

function reference(rows) {
  for (const t of rows)
    if (t.status === "Completed" && t.history.length > 1) {
      t.eventCount = t.history.length;
      t.history = [
        t.history.findLast((h) => ["approve", "complete"].includes(h.action)) ??
          t.history.at(-1),
      ];
    }
  return rows;
}
for (const [size, depth] of [
  [11500, 2],
  [2000, 50],
]) {
  const db = new DatabaseSync(":memory:");
  try {
    const store = storage(db, ":memory:");
    db.exec("BEGIN");
    for (let id = 1; id <= size; id++) {
      const n = id <= 2 ? id - 1 : depth;
      const history = Array.from({ length: n }, (_, i) => ({
        action:
          i === n - 1 && id % 7 === 0
            ? "release"
            : i === n - 1 && id % 5 === 0
              ? "approve"
              : i === n - 1 && id % 3 === 0
                ? "complete"
                : "note",
        note: "Test " + i + " żółć ".repeat(12),
        at: String(i),
      }));
      if (id === 7) history[0].action = "approve";
      store.save(
        "Game",
        { id, status: id % 10 ? "Completed" : "In Progress", history },
        0,
      );
    }
    db.exec("COMMIT");
    const full = () => reference(store.list("Game"));
    const lazy = () => store.list("Game", -1, true);
    assert.deepEqual(lazy(), full());
    assert.deepEqual(
      store.list("Game", size - 5, true),
      store.list("Game", size - 5),
    );
    assert.equal(store.card("Game", 7).history.length, depth);
    assert.equal(store.list("Game")[6].history.length, depth);
    const timings = [[], []];
    for (let i = 0; i < 7; i++)
      for (const j of i % 2 ? [1, 0] : [0, 1]) {
        const start = performance.now();
        const rows = (j ? lazy : full)();
        timings[j].push(performance.now() - start);
        assert.equal(rows.length, size);
      }
    console.log({
      size,
      depth,
      medianMs: timings.map((a) => +a.sort((a, b) => a - b)[3].toFixed(1)),
    });
  } finally {
    db.close();
  }
}
