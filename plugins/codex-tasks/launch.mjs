import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { statSync, realpathSync } from "node:fs";
import { isAbsolute } from "node:path";

export function connect(executable = null) {
  const win = process.platform === "win32";
  const p = spawn(
    executable ? process.execPath : win ? "cmd.exe" : "codex",
    executable
      ? [executable]
      : win
        ? ["/d", "/s", "/c", "codex app-server"]
        : ["app-server"],
    { windowsHide: true },
  );
  let seq = 0,
    dead,
    listener = () => {},
    stderr = "";
  const pending = new Map();
  const write = (o) =>
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...o }) + "\n");
  function fail(err) {
    if (dead) return;
    dead = err;
    for (const x of pending.values()) x.reject(err);
    pending.clear();
    listener({ method: "disconnect", params: { message: err.message } });
  }
  p.stderr.on("data", (d) => (stderr = (stderr + d).slice(-600)));
  p.on("error", fail);
  p.stdin.on("error", fail);
  p.on("close", () => fail(Error(stderr || "Codex zakończył proces")));
  createInterface({ input: p.stdout }).on("line", (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    if (m.method && m.id != null) {
      write({
        id: m.id,
        error: {
          code: -32601,
          message: "Interactive request unavailable. Stop and report blocked.",
        },
      });
      listener({
        method: "approval",
        params: { message: "Wymagana interakcja w Codexie: " + m.method },
      });
    } else if (m.method) listener(m);
    else {
      const q = pending.get(m.id);
      if (q) {
        pending.delete(m.id);
        m.error ? q.reject(Error(m.error.message)) : q.resolve(m.result);
      }
    }
  });
  function call(method, params = {}) {
    if (dead) return Promise.reject(dead);
    return new Promise((resolve, reject) => {
      const id = ++seq,
        timer = setTimeout(() => {
          pending.delete(id);
          reject(Error("Timeout: " + method));
        }, 30000);
      pending.set(id, {
        resolve: (r) => {
          clearTimeout(timer);
          resolve(r);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      write({ id, method, params });
    });
  }
  return {
    call,
    close: () => {
      listener = () => {};
      p.stdin.end();
    },
    listen: (fn) => (listener = fn),
    async init() {
      await call("initialize", {
        clientInfo: { name: "kanban_gamedev", version: "0.2.0" },
      });
      write({ method: "initialized" });
    },
  };
}
async function catalog(c) {
  let cursor;
  const models = [];
  do {
    const r = await c.call("model/list", cursor ? { cursor } : {});
    for (const m of r.data)
      if (!m.hidden)
        models.push({
          id: m.model || m.id,
          label: m.displayName || m.id,
          efforts: m.supportedReasoningEfforts.map((x) => x.reasoningEffort),
          preferred: m.defaultReasoningEffort,
          default: m.isDefault,
        });
    cursor = r.nextCursor;
  } while (cursor);
  if (!models.length) throw Error("Brak modeli. Sprawdź codex login status.");
  return models;
}
export async function launch(a, run, open = connect) {
  const c = open();
  let claim,
    ended = false,
    started = false;
  function end(action, note) {
    if (ended) return;
    ended = true;
    try {
      if (claim) run({ ...claim, action, note });
    } catch (e) {
      console.error(e.message);
    }
    c.close();
  }
  try {
    await c.init();
    const models = await catalog(c);
    if (a.op === "models") return { models };
    const { project, id, version, cwd, model, effort, extra = "" } = a;
    if (!isAbsolute(cwd) || !statSync(cwd).isDirectory())
      throw Error("Wybierz istniejący folder gry");
    const folder = realpathSync(cwd);
    const m = models.find((x) => x.id === model);
    if (!m || (effort && !m.efforts.includes(effort)))
      throw Error("Niedostępny model lub poziom myślenia");
    const task = run({ project }).tasks.find((x) => x.id === id);
    if (!task || task.status !== "To Do" || task.history.length !== version)
      throw Error("Karta zmieniona. Odśwież tablicę.");
    const { thread } = await c.call("thread/start", {
      cwd: folder,
      model,
      ephemeral: false,
      approvalPolicy: "on-request",
      sandbox: "workspace-write",
    });
    const agent = m.label + " · " + (effort || "auto");
    const { key } = run({
      project,
      id,
      version,
      action: "claim",
      thread: thread.id,
      agent,
      note: folder,
    });
    claim = { project, id, key, agent };
    let last = "",
      issue = "";
    c.listen(({ method, params: r }) => {
      if (method === "disconnect") return end("block", r.message);
      if (r.threadId && r.threadId !== thread.id) return;
      if (method === "approval") issue = r.message;
      if (method === "item/completed" && r.item.type === "agentMessage")
        last = r.item.text;
      if (method === "turn/completed") {
        if (issue || r.turn.status !== "completed")
          return end("block", issue || r.turn.error?.message || r.turn.status);
        const status = last
          .trim()
          .match(/^(DONE|REVIEW|BLOCKED)\s*\n([\s\S]+)/);
        const action = status
          ? { DONE: "complete", REVIEW: "review", BLOCKED: "block" }[status[1]]
          : "review";
        end(
          action,
          status?.[2].trim() || last.trim() || "Sprawdź wynik w wątku.",
        );
      }
    });
    const text = [
      "Zrealizuj zadanie #" +
        id +
        " w projekcie " +
        project +
        " (" +
        task.area +
        ").",
      task.title,
      task.details,
      extra
        ? "Dodatkowe instrukcje użytkownika na to uruchomienie:\n" + extra
        : "",
      "Karta jest już zarezerwowana. Status aktualizuje aplikacja, nie używaj narzędzi tablicy. Pracuj w wybranym katalogu na bieżącej gałęzi. Nie commituj bez zgody. Zweryfikuj wynik. W pierwszej linii odpowiedzi końcowej wpisz wyłącznie DONE po zweryfikowaniu kryteriów, REVIEW jeśli potrzebna ocena lub BLOCKED jeśli nie możesz kontynuować. W kolejnych wierszach podaj wynik, testy i ograniczenia.",
    ]
      .filter(Boolean)
      .join("\n\n");
    await c.call("turn/start", {
      threadId: thread.id,
      model,
      ...(effort ? { effort } : {}),
      input: [{ type: "text", text, text_elements: [] }],
    });
    started = true;
    return { thread: thread.id };
  } catch (e) {
    end("block", e.message);
    throw e;
  } finally {
    if (!started && !ended) c.close();
  }
}
