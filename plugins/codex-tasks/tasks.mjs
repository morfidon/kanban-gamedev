import { owner, recover, queueJournal } from "./recovery.mjs";
import { storage } from "./store.mjs";
import { makeIdeas } from "./ideas.mjs";
import { recent, selectProject } from "./recent.mjs";
import { branchOf, submit, status } from "./cloud.mjs";
import { history, measure } from "./performance.mjs";
import { audit } from "./audit.mjs";
import { queue } from "./queue.mjs";
import { conflictIndex, conflicts, questions } from "./checks.mjs";
import { attach, revision } from "./media.mjs";
import { directory } from "./project.mjs";
import { reviewers, brief } from "./reviewers.mjs";
import { launch } from "./launch.mjs";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";

const dir = process.env.TASK_HOME || join(homedir(), ".codex-tasks");
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(join(dir, "tasks.db"));
const store = storage(db, join(dir, "tasks.db"));
db.exec(
  "CREATE TABLE IF NOT EXISTS folders(project TEXT PRIMARY KEY, cwd TEXT NOT NULL)",
);
function remember(project, cwd, override = false) {
  const folder = directory(cwd);
  db.prepare(
    override
      ? "INSERT OR REPLACE INTO folders VALUES (?,?)"
      : "INSERT OR IGNORE INTO folders VALUES (?,?)",
  ).run(project, folder);
}
function folderFor(project) {
  return (
    db.prepare("SELECT cwd FROM folders WHERE project=?").get(project)?.cwd ||
    ""
  );
}
db.exec(
  "CREATE TABLE IF NOT EXISTS decisions(project TEXT PRIMARY KEY, text TEXT NOT NULL)",
);
function decisions(project) {
  return (
    db.prepare("SELECT text FROM decisions WHERE project=?").get(project)
      ?.text || ""
  );
}
db.exec(
  "CREATE TABLE IF NOT EXISTS media(id TEXT PRIMARY KEY, project TEXT, content BLOB)",
);
db.exec("CREATE TABLE IF NOT EXISTS benchmarks(project TEXT,data TEXT)");
db.exec(
  "CREATE TABLE IF NOT EXISTS environments(project TEXT PRIMARY KEY, env TEXT NOT NULL)",
);
function config(project) {
  const cwd = folderFor(project);
  let valid = false;
  try {
    valid = !!directory(cwd);
  } catch {}
  const env =
    db.prepare("SELECT env FROM environments WHERE project=?").get(project)
      ?.env || "";
  return { cwd, valid, env };
}
const internal = Symbol();
// Keep recovery checks proportional to active cards even on a large archive.
db.exec(
  "CREATE INDEX IF NOT EXISTS active_launches ON cards(project,id) WHERE status='In Progress'",
);
recover(db, store);
// The browser server can survive the loss of a separate Codex process.
if (process.argv.includes("--web"))
  setInterval(() => {
    try {
      recover(db, store);
    } catch (error) {
      console.error(error.message);
    }
  }, 30000).unref();
const journal = queueJournal(db, store);
db.exec(
  "CREATE TABLE IF NOT EXISTS board_identity(singleton INTEGER PRIMARY KEY CHECK(singleton=1), namespace TEXT NOT NULL)",
);
db.prepare("INSERT OR IGNORE INTO board_identity VALUES(1,?)").run(
  randomUUID(),
);
const draftScope = db
  .prepare("SELECT namespace FROM board_identity")
  .get().namespace;
function managedRun(a) {
  return a.action === "claim" ? run({ ...a, [internal]: true }) : run(a);
}
const watching = new Set();
function watch(project, id, key, cloudId) {
  if (watching.has(cloudId)) return;
  watching.add(cloudId);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const t = store.card(project, id);
      if (t?.cloudId !== cloudId || t.status !== "In Progress") {
        clearInterval(timer);
        watching.delete(cloudId);
        return;
      }
      const action = await status(cloudId);
      if (action !== "note") {
        run({
          project,
          id,
          key,
          agent: "Cloud",
          action,
          note:
            action === "review"
              ? "Wynik dostępny w Cloud."
              : "Sprawdź zadanie w Cloud.",
        });
        clearInterval(timer);
        watching.delete(cloudId);
      }
    } catch {
    } finally {
      busy = false;
    }
  }, 30000);
  timer.unref();
}
for (const { project, data } of db
  .prepare("SELECT project,data FROM cards WHERE status='In Progress'")
  .all()) {
  const t = JSON.parse(data);
  if (t.cloudId && t.key) watch(project, t.id, t.key, t.cloudId);
}
// Cache discovery only. Launch always validates the live catalog and checkout.
const discovery = new Map();
function discover(name, read, ttl) {
  const now = Date.now(),
    entry = discovery.get(name);
  if (entry && entry.until > now) return entry.result;
  const result = Promise.resolve().then(read);
  discovery.set(name, { until: now + ttl, result });
  result.catch(() => {
    if (discovery.get(name)?.result === result) discovery.delete(name);
  });
  return result;
}
async function start(a) {
  check(typeof a.project === "string" && a.project.trim(), "Podaj projekt");
  if (a.op === "recent") return discover("recent", () => recent(db), 10000);
  if (["selectProject", "configure"].includes(a.op)) discovery.delete("recent");
  if (a.op === "selectProject") return { project: selectProject(db, a.cwd) };
  const cfg = config(a.project);
  if (a.op === "configure") {
    const env = (a.env || "").trim();
    check(!env || /^[a-zA-Z0-9_-]+$/.test(env), "Nieprawidłowe ID środowiska");
    db.exec("BEGIN IMMEDIATE");
    try {
      check(
        a.previous === JSON.stringify(config(a.project)),
        "Ustawienia zmienione. Odśwież tablicę.",
      );
      remember(a.project, a.cwd, true);
      db.prepare("INSERT OR REPLACE INTO environments VALUES (?,?)").run(
        a.project,
        env,
      );
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
    return config(a.project);
  }
  if (["start", "queueStart", "cloud"].includes(a.op)) {
    check(
      cfg.valid && cfg.cwd === a.cwd,
      "Folder projektu zmieniony lub niedostępny. Otwórz ustawienia.",
    );
  }
  if (a.op === "cloud") {
    const { project, id, version } = a;
    const t = store.card(project, id);
    check(
      t &&
        !t.audit &&
        cfg.env &&
        cfg.env === a.env &&
        a.branch &&
        a.branch === branchOf(cfg.cwd),
      "Sprawdź środowisko Cloud i aktualną gałąź.",
    );
    const agent = "Cloud",
      args = { project, id, agent };
    const { key } = run({
      ...args,
      version,
      action: "claim",
      [internal]: true,
      isolated: true,
      note: "Cloud · " + a.branch,
    });
    try {
      const text = [
        "Zadanie #" + id,
        t.title,
        t.details,
        t.files,
        decisions(project),
        a.extra,
        "Pracuj tylko nad opisanym zadaniem. Zachowaj cudze zmiany. Nie scalaj gałęzi. Podaj zmienione pliki, wykonane testy, niezweryfikowane kryteria i kroki testu w grze.",
      ]
        .filter(Boolean)
        .join("\n\n");
      const cloudId = await submit(cfg.env, a.branch, text);
      run({
        ...args,
        key,
        action: "note",
        [internal]: true,
        cloudId,
        note: cloudId,
      });
      watch(project, id, key, cloudId);
      return { cloudId };
    } catch (e) {
      run({ ...args, key, action: "block", note: e.message });
      throw e;
    }
  }
  if (a.op === "cloudReview") {
    const t = store.card(a.project, a.id);
    check(t?.cloudId && t.key, "Brak aktywnego zadania Cloud");
    return run({
      project: a.project,
      id: t.id,
      version: a.version,
      key: t.key,
      action: "review",
      agent: "Ty",
      note: "Ręcznie przekazano do oceny.",
    });
  }

  check(
    [
      "models",
      "start",
      "playtest",
      "queueStatus",
      "queueStart",
      "queueStop",
      "photo",
      "decisions",
    ].includes(a.op),
    "Nieznana operacja",
  );
  if (a.op === "playtest") {
    const commit = revision(folderFor(a.project));
    return run({
      project: a.project,
      title: a.title,
      action: "add",
      area: "Playtest",
      details: a.details || "",
      agent: "Playtest",
      commit,
      image: a.image,
    });
  }
  if (a.op === "photo") {
    const data = db
      .prepare("SELECT content FROM media WHERE project=? AND id=?")
      .get(a.project, a.photo);
    check(data, "Brak zdjęcia");
    return { data: Buffer.from(data.content).toString("base64") };
  }

  if (a.op === "decisions") {
    check(
      typeof a.text === "string" && a.text.length <= 10000,
      "Maksymalnie 10000 znaków",
    );
    db.exec("BEGIN IMMEDIATE");
    try {
      check(decisions(a.project) === a.previous, "Zmieniono decyzje. Odśwież.");
      db.prepare("INSERT OR REPLACE INTO decisions VALUES (?,?)").run(
        a.project,
        a.text,
      );
      db.exec("COMMIT");
      return { saved: true };
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  a.decisions = decisions(a.project);
  if (a.op === "queueStatus") recover(db, store);
  if (["queueStart", "queueStop", "queueStatus"].includes(a.op))
    return queue(a, managedRun, launch, journal);

  let review = brief(a.reviewer);
  if (a.op === "start") {
    const t = store.card(a.project, a.id);
    if (t?.audit)
      review =
        audit(directory(a.cwd), t.audit) +
        "\nKarty do porównania:\n" +
        run({ project: a.project })
          .tasks.slice(-150)
          .map((x) => [x.status, x.title].join(" · "))
          .join("\n");
  }
  let result;
  if (a.op === "models") {
    result = await discover(
      "catalog",
      async () => ({
        ...(await launch({ ...a, review }, managedRun)),
        reviewers: [...reviewers().keys()].sort(),
      }),
      15000,
    );
  } else {
    try {
      result = await launch({ ...a, review }, managedRun);
    } catch (err) {
      discovery.delete("catalog");
      throw err;
    }
  }

  return { ...result, ...cfg, branch: cfg.env ? branchOf(cfg.cwd) : "" };
}
const html = readFileSync(new URL("./board.html", import.meta.url), "utf8")
  .replace("/*motion*/", () =>
    readFileSync(new URL("./motion.js", import.meta.url), "utf8"),
  )
  .replace("/*ideas*/", () =>
    readFileSync(new URL("./ideas.js", import.meta.url), "utf8"),
  )
  .replace("/*studio*/", () =>
    readFileSync(new URL("./studio.js", import.meta.url), "utf8"),
  );
const uri = "ui://codex-tasks/board-v130";
const mimeType = "text/html;profile=mcp-app";
const scheduleIdeas = makeIdeas(
  (project) => run({ project }),
  (a) => run({ ...a, action: "ideaResult", agent: "Codex", [internal]: true }),
);
const actions = [
  "undo",
  "release",
  "idea",
  "categorize",
  "sortIdea",
  "expandIdea",
  "promote",
  "archiveIdea",
  "restoreIdea",
  "starIdea",
  "editIdea",
  "measure",
  "pair",
  "suggest",
  "accept",
  "reject",
  "comment",
  "add",
  "claim",
  "note",
  "block",
  "review",
  "complete",
  "reopen",
  "approve",
  "edit",
  "link",
];
const names = ["To Do", "In Progress", "Blocked", "Review", "Completed"];
function check(ok, msg) {
  if (!ok) throw Error(msg);
}
function run(a = {}, webSince = null, lazyArchive = false) {
  const {
    action,
    project = "Game",
    id,
    priority = 2,
    depends = [],
    thread = "",
    agent = "Codex",
    note = "",
    title = "",
    area = "Gameplay",
    details = "",
    commit = "",
  } = a;
  check(typeof project === "string" && project.trim(), "Podaj projekt");
  if (action === "measure")
    return measure(
      db,
      { ...a, project },
      folderFor(project),
      run({ project }).tasks,
    );
  if (action)
    check(
      actions.includes(action) || (action === "ideaResult" && a[internal]),
      "Nieznana akcja",
    );
  if (id != null)
    check(Number.isSafeInteger(id) && id > 0, "Podaj dodatni numer karty.");
  if (a.version != null)
    check(
      Number.isSafeInteger(a.version) && a.version > 0,
      "Wersja to liczba wpisów historii karty.",
    );
  if (["add", "edit", "suggest", "idea"].includes(action)) {
    check(typeof area === "string" && area.trim(), "Podaj obszar zadania.");
    for (const field of ["files", "feature"])
      check(
        a[field] == null || typeof a[field] === "string",
        "Pole " + field + " musi zawierać tekst.",
      );
  }
  if (action === "comment")
    check(typeof note === "string" && note.trim(), "Wpisz komentarz.");
  for (const v of [agent, note, title, area, details, commit, thread])
    check(typeof v === "string", "Oczekiwano tekstu");
  check(
    !thread || /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(thread),
    "Wymagany UUID wątku",
  );
  db.exec(action ? "BEGIN IMMEDIATE" : "BEGIN");
  try {
    const cursor =
      webSince === null
        ? null
        : (store
            .sql("SELECT rev,locks FROM boards WHERE project=?")
            .get(project) ?? { rev: 0, locks: 0 });
    const delta =
      cursor &&
      Number.isSafeInteger(webSince) &&
      webSince >= 0 &&
      webSince <= cursor.rev;
    const tasks = action
      ? store.candidates(project, action, id, a.source)
      : store.list(project, delta ? webSince : -1, lazyArchive);
    if (a.cwd && !action) remember(project, a.cwd);
    const indexed = new Map(action ? tasks.map((t) => [t.id, t]) : []);
    const find = (i) => {
      if (!indexed.has(i)) indexed.set(i, store.card(project, i));
      return indexed.get(i);
    };
    let t = id != null ? store.card(project, id) : undefined,
      key;
    let previousLength = t?.history.length ?? 0,
      oldStatus = t?.status;
    if (action) {
      if (action === "add" || action === "suggest" || action === "idea") {
        const suggestion = action === "suggest";
        if (suggestion) {
          const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
          check(
            !tasks.some(
              (x) => x.status !== "Rejected" && norm(x.title) === norm(title),
            ),
            "Propozycja już istnieje",
          );
          check(
            details.trim() &&
              Number.isInteger(a.confidence) &&
              a.confidence >= 0 &&
              a.confidence <= 100 &&
              Number.isInteger(a.difficulty) &&
              a.difficulty >= 1 &&
              a.difficulty <= 10 &&
              [a.impact, a.risk].every((v) =>
                ["low", "medium", "high"].includes(v),
              ),
            "Podaj dowody i ocenę propozycji",
          );
        }
        check(
          title.trim() &&
            Array.isArray(depends) &&
            depends.every(
              (i) => Number.isSafeInteger(i) && names.includes(find(i)?.status),
            ) &&
            new Set(depends).size === depends.length,
          "Podaj tytuł i różne numery istniejących zadań. Pomysły i propozycje najpierw przenieś do To Do.",
        );
        if (action === "add" && !a.source && !a.audit && !a.image) {
          const norm = (v) =>
            (v || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pl");
          const duplicate = tasks.find(
            (x) =>
              names.includes(x.status) &&
              x.status !== "Completed" &&
              !x.photo &&
              !x.audit &&
              !x.source &&
              norm(x.title) === norm(title) &&
              norm(x.area) === norm(area) &&
              x.details.trim() === details.trim() &&
              x.priority === priority &&
              norm(x.feature) === norm(a.feature) &&
              (x.files || "").trim() === (a.files || "").trim() &&
              x.depends.length === depends.length &&
              x.depends.every((i) => depends.includes(i)),
          );
          if (duplicate)
            throw Error(
              "Identyczne zadanie już istnieje (#" +
                duplicate.id +
                ", " +
                duplicate.status +
                "). Użyj tej karty lub doprecyzuj zakres.",
            );
        }
        t = {
          id: store
            .sql(
              "SELECT coalesce(max(id),0)+1 AS next FROM cards WHERE project=?",
            )
            .get(project).next,
          title,
          area,
          details,
          priority,
          depends,
          status: suggestion ? "Inbox" : names[0],
          ...(suggestion
            ? {
                risk: a.risk,
                impact: a.impact,
                difficulty: a.difficulty,
                confidence: a.confidence,
                thread,
              }
            : {}),
          history: [],
        };
        if (action === "idea") {
          check(
            title.trim().length <= 3000,
            "Pomysł może mieć do 3000 znaków.",
          );
          t.status = "Idea";
          t.original = title.trim();
          t.title = t.original;
          t.area = a.area?.trim() || "Bez kategorii";
          if (!a.area?.trim() && a.auto !== false) t.pendingAI = "sort";
        }
        if (a.audit) {
          check(
            Number.isInteger(a.audit) && a.audit > 0 && a.audit <= 100,
            "1–100",
          );
          t.audit = a.audit;
        }
        if (a.image) t.photo = attach(db, project, a.image);
        previousLength = 0;
        oldStatus = undefined;
      } else if (action === "claim" && id == null) {
        const active = store.active(project);
        const overlaps = conflictIndex(active);
        const chosen = tasks.find(
          (x) =>
            (!a.area || x.area === area) &&
            x.depends.every((i) => find(i)?.status === names[4]) &&
            (a.isolated || a.override || !overlaps(x).length),
        );
        if (chosen) {
          t = store.card(project, chosen.id);
          previousLength = t.history.length;
          oldStatus = t.status;
        }
      }
      check(
        t,
        id != null
          ? "Brak karty #" + id + " w tym projekcie. Odśwież tablicę."
          : "Brak gotowego zadania bez konfliktu. Sprawdź obszar, zależności i aktywne rezerwacje.",
      );
      if (a.version != null)
        check(
          t.history.length === a.version,
          "Karta zmieniona. Odśwież widok.",
        );
      const undo = t.undo;
      delete t.undo;
      if (
        [
          "edit",
          "release",
          "promote",
          "editIdea",
          "categorize",
          "archiveIdea",
          "restoreIdea",
          "starIdea",
        ].includes(action)
      ) {
        t.undo = Object.fromEntries(
          [
            "status",
            "title",
            "area",
            "priority",
            "feature",
            "files",
            "details",
            "release",
            "star",
            "variants",
            "analysis",
            "companion",
          ].map((k) => [k, t[k] ?? null]),
        );
      }
      if (action === "undo") {
        check(
          undo && a.version === t.history.length,
          "Brak aktualnej zmiany do cofnięcia",
        );
        if (undo.status === "Idea" && t.status === "To Do")
          check(
            !tasks.some((x) => x.depends.includes(t.id)),
            "Inne zadanie zależy od tej karty",
          );
        for (const [k, v] of Object.entries(undo)) {
          if (v === null) delete t[k];
          else t[k] = v;
        }
      } else if (action === "restoreIdea") {
        check(t.status === "ArchivedIdea", "Pomysł nie jest w archiwum");
        t.status = "Idea";
      } else if (t.status === "Idea" || t.status === "ArchivedIdea") {
        check(
          t.status === "Idea" &&
            [
              "idea",
              "categorize",
              "sortIdea",
              "expandIdea",
              "promote",
              "archiveIdea",
              "starIdea",
              "editIdea",
              "ideaResult",
            ].includes(action),
          "Pomysł nie jest zadaniem",
        );
        if (action !== "idea") {
          delete t.pendingAI;
          delete t.aiError;
        }
        if (action === "editIdea") {
          check(a.area?.trim() && area.length <= 60, "Podaj kategorię");
          t.area = area.trim();
          if (t.title !== title.trim()) {
            delete t.analysis;
            delete t.variants;
            delete t.companion;
          }
          check(title.trim() && title.length <= 3000, "Sprawdź treść pomysłu");
          t.title = title.trim();
        }
        if (action === "starIdea") t.star = !t.star;
        if (action === "archiveIdea") t.status = "ArchivedIdea";
        if (action === "categorize") {
          check(a.area?.trim() && area.length <= 60, "Podaj kategorię");
          t.area = area.trim();
        }
        if (action === "sortIdea") t.pendingAI = "sort";
        if (action === "expandIdea") {
          if (a.source) {
            const other = find(a.source);
            check(
              other?.status === "Idea" && other.id !== t.id,
              "Wybierz aktywny pomysł",
            );
            t.companion = other.title;
          } else delete t.companion;
          delete t.analysis;
          delete t.variants;
          t.pendingAI = "expand";
        }
        if (action === "ideaResult") {
          if (a.failed) t.aiError = true;
          else if (a.variants) {
            t.variants = a.variants;
            t.analysis = a.analysis;
          } else t.area = area;
        }
        if (action === "promote") {
          if (a.variant != null) {
            const chosen = t.variants?.[a.variant];
            check(Number.isInteger(a.variant) && chosen, "Wybierz wariant");
            t.title = chosen.title;
            t.details = [
              chosen.details,
              ...(t.companion ? ["Drugi pomysł · " + t.companion] : []),
              "Test w grze · " + chosen.test,
              "Pierwotny pomysł · " + t.original,
            ].join("\n\n");
          }
          t.status = names[0];
          if (t.area === "Bez kategorii") t.area = "Gameplay";
        }
      } else
        check(
          ![
            "ideaResult",
            "categorize",
            "sortIdea",
            "expandIdea",
            "promote",
            "archiveIdea",
            "starIdea",
            "editIdea",
          ].includes(action),
          "Karta nie jest pomysłem",
        );
      if (["accept", "reject", "comment"].includes(action)) {
        check(t.status === "Inbox", "Propozycja już rozpatrzona");
        if (action === "accept") {
          t.status = names[0];
          delete t.thread;
        }
        if (action === "reject") t.status = "Rejected";
      }
      if (["reopen", "edit"].includes(action))
        check(
          !["Inbox", "Rejected"].includes(t.status),
          "Najpierw zaakceptuj propozycję",
        );
      if (action === "claim") {
        check(
          t.status === names[0],
          "Zadanie #" +
            t.id +
            " ma status " +
            t.status +
            (t.agent ? " (" + t.agent + ")" : "") +
            ". Wybierz inne gotowe zadanie. Nie zmieniaj tej rezerwacji.",
        );
        const waiting = t.depends.filter((i) => find(i)?.status !== names[4]);
        check(
          !waiting.length,
          "Zadanie #" +
            t.id +
            " czeka na #" +
            waiting.join(", #") +
            ". Sprawdź zależności przed ponowną próbą.",
        );
        check(
          thread || a[internal],
          "Odczytaj CODEX_THREAD_ID w powłoce bieżącego wątku lub użyj ID rozmowy nadrzędnej",
        );
        const overlap = conflicts(t, store.active(project));
        check(
          !overlap.length || a.isolated || a.override,
          "Konflikt plików: " +
            overlap.join(", ") +
            ". Użyj worktree lub poczekaj.",
        );
        delete t.changed;
        t.isolated = !!a.isolated;
        if (a[internal]) t.launchOwner = owner;
        key = t.key = randomUUID();
        Object.assign(t, { agent, thread, status: names[1] });
      }
      if (["note", "block", "review", "complete"].includes(action)) {
        check(
          t.status === names[1] && a.key === t.key,
          "Nieaktualna rezerwacja #" +
            t.id +
            ". Zatrzymaj pracę i odśwież tablicę. Nie przejmuj cudzej karty.",
        );
        check(note.trim(), "Dodaj opis wyniku lub przeszkody");
        if (Number.isSafeInteger(a.changed) && a.changed > 0)
          t.changed = a.changed;
        if (a[internal] && a.cloudId) t.cloudId = a.cloudId;
        t.status = names[{ note: 1, block: 2, review: 3, complete: 4 }[action]];
        if (t.cloudId || action !== "note") delete t.launchOwner;
        if (action !== "note") {
          delete t.key;
          delete t.interrupted;
        }
      }
      if (action === "pair") {
        check(t.status !== "In Progress" || t.key === a.key, "Brak rezerwacji");
        t.pair = [attach(db, project, a.before), attach(db, project, a.after)];
      }
      if (action === "release") {
        check(
          t.status === "Completed" && note.length <= 40,
          "Sprawdź wersję i status",
        );
        t.release = note.trim();
      }
      if (action === "approve") {
        check(t.status === names[3], "Zadanie poza Review");
        t.status = names[4];
      }
      if (action === "reopen") {
        check(
          t.status !== "In Progress" || a.version === t.history.length,
          "Odśwież kartę i potwierdź zwolnienie bieżącej rezerwacji z aktualną wersją.",
        );
        t.status = names[0];
        delete t.launchOwner;
        delete t.interrupted;
        delete t.cloudId;
        delete t.key;
        delete t.agent;
        delete t.thread;
      }
      if (action === "link") {
        check(
          t.status !== "In Progress" || t.key === a.key,
          "Zmiana aktywnego wątku wymaga klucza rezerwacji.",
        );
        check(thread, "Podaj ID rozmowy");
        t.thread = thread;
      }
      if (action === "edit") {
        check(t.status === names[0] && title.trim(), "Edytuj kartę w To Do.");
        Object.assign(t, { title, details, area, priority });
      }
      check(
        Number.isInteger(t.priority) && t.priority >= 0 && t.priority <= 4,
        "P0–P4",
      );
      if (["complete", "approve", "review"].includes(action))
        t.checks = questions(t);
      if (action === "add" && a.source) {
        const parent = find(a.source);
        check(
          parent && parent.checks?.some((q) => q.title === details),
          "Nieaktualne pytanie",
        );
        check(
          !tasks.some((x) => x.source === a.source && x.details === details),
          "Już dodano",
        );
        t.source = a.source;
      }
      if (
        ["suggest", "add", "edit"].includes(action) &&
        typeof a.files === "string"
      )
        t.files = a.files;
      if (
        ["add", "edit", "suggest"].includes(action) &&
        typeof a.feature === "string"
      )
        t.feature = a.feature.trim();
      const last = t.history.at(-1);
      const retry =
        action === "note" &&
        last?.action === action &&
        last.note === note &&
        last.agent === agent &&
        last.thread === (thread || t.thread) &&
        last.commit === commit;
      if (!retry)
        t.history.push({
          action,
          at: new Date().toISOString(),
          note,
          commit,
          cloudId: t.cloudId,
          thread: thread || t.thread,
          agent,
          status: t.status,
        });
      store.save(project, t, previousLength, oldStatus);
    }
    const projects = db
      .prepare(
        "SELECT project FROM boards UNION SELECT project FROM decisions UNION SELECT project FROM benchmarks UNION SELECT project FROM folders ORDER BY project",
      )
      .all()
      .map((r) => r.project);
    const active = action
      ? t.status === "To Do"
        ? store.active(project)
        : []
      : delta
        ? store.active(project)
        : tasks.filter((x) => x.status === "In Progress" && !x.isolated);
    const overlaps = conflictIndex(active);
    const sync = cursor ? { revision: cursor.rev, delta: !!delta } : {};
    if (delta && cursor.locks > webSince) {
      sync.locked = {};
      for (const row of store.candidates(project, "claim")) {
        const hits = overlaps(row);
        if (hits.length) sync.locked[row.id] = hits;
      }
    }
    db.exec("COMMIT");
    if (action && t?.pendingAI) scheduleIdeas(project);
    return {
      project,
      projects,
      ...sync,
      draftScope,
      benchmarks: history(db, project),
      decisions: decisions(project),
      ...config(project),
      selected: t?.id,
      key,
      tasks: (action ? [t] : tasks).map(
        ({ key, undo, launchOwner, ...rest }) => ({
          canUndo: !!undo,
          ...rest,
          conflicts: rest.status === "To Do" ? overlaps(rest) : [],
        }),
      ),
    };
  } catch (e) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw e;
  }
}
const str = { type: "string" },
  int = { type: "integer" };
const tools = [
  {
    name: "board",
    description:
      "Show the game board. Pass the current absolute game folder as cwd without project to resolve the matching board. Reuse the returned project in later calls.",
    inputSchema: { type: "object", properties: { project: str, cwd: str } },
    _meta: {
      ui: { resourceUri: uri },
      "openai/ui": { entrypoints: [{ type: "global" }] },
    },
  },
  {
    name: "task",
    description:
      "idea stores a loose thought outside To Do. Supply area or omit for automatic classification. expandIdea creates 3 variants. promote only at user request (optional variant 0-2). measure records actual scenario, optional id/commit, fps, low (1%), ram (MB), draw calls. suggest to Inbox with details containing evidence and steps, risk/impact low|medium|high, confidence 0-100 and difficulty 1-10. Only accept or reject at user request. add to queue. claim with real thread UUID and optional id or area, returns private key for note/block/review/complete with note. Only approve or reopen on human request. Pass version equal to the current history length for edits and reopening (required for active reservations). edit replaces title, details, area, priority.",
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        auto: { type: "boolean" },
        variant: int,
        action: { enum: actions, type: "string" },
        project: str,
        id: int,
        title: str,
        area: str,
        before: str,
        after: str,
        files: str,
        scenario: str,
        fps: { type: "number" },
        low: { type: "number" },
        ram: { type: "number" },
        draw: { type: "number" },
        feature: str,
        audit: int,
        source: int,
        priority: int,
        risk: str,
        impact: str,
        confidence: int,
        difficulty: int,
        details: str,
        depends: { type: "array", items: int },
        thread: str,
        agent: str,
        note: str,
        commit: str,
        key: str,
        version: int,
      },
    },
  },
];
tools.push({
  name: "list_tasks",
  description: "Read board data without rendering another widget.",
  inputSchema: tools[0].inputSchema,
  annotations: { readOnlyHint: true },
});
const launcher = {
  name: "start_game_thread",
  description:
    "Interactive board only. Start a local Codex thread after user selects a folder and clicks Start.",
  _meta: { ui: { visibility: ["app"] } },
  inputSchema: {
    type: "object",
    properties: {
      op: {
        type: "string",
        enum: [
          "recent",
          "selectProject",
          "configure",
          "cloud",
          "cloudReview",
          "models",
          "queueStart",
          "queueStop",
          "queueStatus",
          "playtest",
          "photo",
          "decisions",
          "start",
        ],
      },
      project: str,
      id: int,
      version: int,
      cwd: str,
      env: str,
      branch: str,
      model: str,
      effort: str,
      text: str,
      image: str,
      photo: str,
      title: str,
      details: str,
      previous: str,
      reviewer: str,
      extra: str,
      jobs: { type: "array", items: { type: "object" } },
      parallel: int,
      limit: int,
      lowOnly: { type: "boolean" },
      override: { type: "boolean" },
      worktree: { type: "boolean" },
      persistent: { type: "boolean" },
    },
    required: ["op"],
  },
};
let apps = false;
async function rpc({ method, params: p }) {
  switch (method) {
    case "initialize":
      apps = !!p?.capabilities?.extensions?.["io.modelcontextprotocol/ui"];
      return {
        protocolVersion: "2025-06-18",
        capabilities: { resources: {}, tools: {} },
        serverInfo: { name: "codex-tasks", version: "0.13.0" },
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: apps ? [...tools, launcher] : tools };
    case "resources/list":
      return { resources: [{ uri, name: "Codex Tasks", mimeType }] };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "resources/read":
      check(p.uri === uri, "Unknown resource");
      return { contents: [{ uri, mimeType, text: html }] };
    case "tools/call":
      try {
        check(
          tools.some((t) => t.name === p.name) ||
            (apps && p.name === launcher.name),
          "Unknown tool",
        );
        const r =
          p.name === launcher.name
            ? await start(p.arguments)
            : run(
                p.name !== "task"
                  ? {
                      project:
                        p.name === "board" && p.arguments?.cwd
                          ? selectProject(
                              db,
                              p.arguments.cwd,
                              p.arguments.project,
                            )
                          : p.arguments?.project,
                    }
                  : p.arguments,
              );
        return {
          structuredContent: r,
          content: [{ type: "text", text: JSON.stringify(r) }],
        };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: e.message }] };
      }
    default:
      throw Error("Method not found");
  }
}
if (process.argv.includes("--web")) {
  // data_version tracks other connections. total_changes tracks this one.
  // Sample before reading so a concurrent commit can only cause an extra read.
  const instance = randomUUID();
  const version = db.prepare("PRAGMA data_version");
  const changes = db.prepare("SELECT total_changes() AS n");
  const listeners = new Set();
  const signal = () =>
    [instance, version.get().data_version, changes.get().n].join(".");
  let lastSignal,
    heartbeat = 0;
  // One watcher for all tabs, including writes from independent MCP processes.
  setInterval(() => {
    if (!listeners.size) return;
    try {
      const next = signal();
      const ping = ++heartbeat % 40 === 0;
      if (next === lastSignal && !ping) return;
      for (const client of listeners) {
        if (client.writableNeedDrain) {
          client.destroy();
          continue;
        }
        client.write(
          next === lastSignal ? ": keepalive\n\n" : "data: " + next + "\n\n",
        );
      }
      lastSignal = next;
    } catch {
      for (const client of listeners) client.destroy();
    }
  }, 400).unref();
  function boardTag(project) {
    return [
      instance,
      version.get().data_version,
      changes.get().n,
      +config(project).valid,
      encodeURIComponent(project),
    ].join(".");
  }
  const target = process.argv[process.argv.indexOf("--web") + 1];

  const initial = target ? selectProject(db, target) : null;
  const host = "127.0.0.1:47631";
  createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      check(req.headers.host === host, "Host");
      if (req.method === "GET" && req.url === "/events") {
        check(
          !req.headers.origin || req.headers.origin === "http://" + host,
          "Origin",
        );
        const initialSignal = signal();
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          Connection: "keep-alive",
        });
        listeners.add(res);
        res.once("close", () => listeners.delete(res));
        res.write("retry: 3000\ndata: " + initialSignal + "\n\n");
        return;
      }
      if (req.method === "GET" && req.url === "/") {
        res.setHeader("Content-Type", "text/html;charset=utf-8");
        return res.end(
          html.replace("/*initial-board*/", () =>
            initial
              ? "project=" +
                JSON.stringify(initial).replaceAll("<", "\\u003c") +
                ";fromFolder=true;"
              : "",
          ),
        );
      }
      check(
        req.method === "POST" &&
          req.url === "/api" &&
          req.headers.origin === "http://" + host &&
          req.headers["content-type"] === "application/json",
        "Origin",
      );
      let body = "";
      req.setEncoding("utf8");
      for await (const part of req) {
        body += part;
        check(body.length < 22000000, "Limit");
      }
      res.setHeader("Content-Type", "application/json");
      const a = JSON.parse(body);
      if (typeof a.project === "string" && a.historyOnly === true) {
        // Events are append-only. Clients use the prefix belonging to their snapshot.
        if (Number.isSafeInteger(a.id))
          return res.end(
            JSON.stringify(store.card(a.project, a.id)?.history ?? []),
          );
        const rows = store
          .sql(
            "SELECT id,'['||group_concat(data,',' ORDER BY seq)||']' AS data FROM events WHERE project=? GROUP BY id",
          )
          .all(a.project);
        return res.end(
          "{" +
            rows
              .map((row) => JSON.stringify(String(row.id)) + ":" + row.data)
              .join(",") +
            "}",
        );
      }
      if (typeof a.project === "string" && Object.keys(a).length === 1) {
        const tag = boardTag(a.project);
        res.setHeader("X-Board-Version", tag);
        const client = req.headers["x-board-version"];
        if (client === tag) {
          res.writeHead(204);
          return res.end();
        }
        if (req.headers["x-delta"] === "1") {
          const valid =
            client?.startsWith(instance + ".") &&
            client.split(".").slice(4).join(".") ===
              encodeURIComponent(a.project);
          const board = run(
            a,
            valid ? Number(req.headers["x-revision"]) : -1,
            req.headers["x-archive"] === "lazy",
          );
          return res.end(JSON.stringify(board));
        }
      }
      res.end(JSON.stringify(a.op ? await start(a) : run(a)));
    } catch (e) {
      res.writeHead(400);
      res.end(e.message);
    }
  }).listen(47631, "127.0.0.1", () => console.log("http://" + host));
} else {
  for await (const line of createInterface({ input: process.stdin })) {
    let m;
    try {
      m = JSON.parse(line);
      if (m.id != null)
        console.log(
          JSON.stringify({ jsonrpc: "2.0", id: m.id, result: await rpc(m) }),
        );
    } catch (e) {
      console.log(
        JSON.stringify({
          jsonrpc: "2.0",
          id: m?.id ?? null,
          error: { code: -32601, message: e.message },
        }),
      );
    }
  }
}
