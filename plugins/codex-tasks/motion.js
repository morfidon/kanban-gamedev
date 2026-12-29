// All motion is decorative. State changes never wait for an animation.
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const modes = {
  subtle: "Subtelny",
  dynamic: "Dynamiczny",
  minimal: "Minimalny",
  off: "Wyłączony",
};
const mode = () => (reduced.matches ? "off" : pref("motion", "subtle"));
const moving = () =>
  !document.hidden &&
  !document.body.classList.contains("paused") &&
  mode() !== "off" &&
  !!Element.prototype.animate;
const detailed = () => moving() && mode() !== "minimal";
function syncMotion() {
  document.body.dataset.motion = mode();
  for (const a of document.getAnimations())
    if (a.id.startsWith("kg-")) a.cancel();
}
reduced.addEventListener("change", syncMotion);
function play(el, frames, duration = 200, channel = "move", delay = 0) {
  if (!el || !moving()) return;
  const id = "kg-" + channel;
  for (const a of el.getAnimations()) if (a.id === id) a.cancel();
  const minimal = mode() === "minimal";
  return el.animate(minimal ? [{ opacity: 0.72 }, { opacity: 1 }] : frames, {
    id,
    duration: minimal ? 85 : duration,
    delay: minimal ? 0 : delay,
    fill: "backwards",
    easing:
      mode() === "dynamic" && channel === "move"
        ? "cubic-bezier(.2,.82,.22,1.12)"
        : "cubic-bezier(.22,.75,.22,1)",
  });
}
function fadeIn(el, ms = 180) {
  return play(el, [{ opacity: 0 }, { opacity: 1 }], ms, "fade");
}
function pulse(el, color = "#75edbe") {
  play(
    el,
    [
      { boxShadow: "inset 0 0 0 2px " + color, backgroundColor: color + "33" },
      { boxShadow: "inset 0 0 0 0 transparent" },
    ],
    790,
    "pulse",
  );
}
// Reconcile the two lists by stable IDs. Keep unchanged descendants and
// active text fields in place even during a poll from another worker.
function nodeKey(el) {
  if (el.nodeType !== 1) return "#text";
  const d = el.dataset;
  return el.tagName + ":" + (d.id ?? d.i ?? d.group ?? d.lane ?? d.area ?? "");
}
const watchVisibility = window.IntersectionObserver
  ? new IntersectionObserver(
      (entries) => {
        for (const item of entries)
          if (observed.has(item.target))
            item.target.toggleAttribute("data-out", !item.isIntersecting);
      },
      { rootMargin: "80px" },
    )
  : null;
const observed = new Set();
function observeCards() {
  if (!watchVisibility) return;
  const movingCards = new Set(
    document.querySelectorAll(
      '[data-lane="In Progress"] article,.thought:has(.sorting)',
    ),
  );
  for (const el of observed)
    if (!movingCards.has(el)) {
      el.removeAttribute("data-out");
      watchVisibility.unobserve(el);
      observed.delete(el);
    }
  for (const el of movingCards)
    if (!observed.has(el)) {
      observed.add(el);
      watchVisibility.observe(el);
    }
}
function patchList(root, markup) {
  if (root.lastMarkup === markup && !root.querySelector("input")) return;
  root.lastMarkup = markup;
  const template = document.createElement("template");
  template.innerHTML = markup;
  const cards = new Map(
    [...root.querySelectorAll("article,.thought")].map((x) => [nodeKey(x), x]),
  );
  function sync(host, source) {
    if (
      host.dataset.lane === "Completed" &&
      host.lastQuery !== $("#query").value
    ) {
      host.lastQuery = $("#query").value;
      if (tasks.length > 500 && !host.contains(document.activeElement)) {
        host.replaceChildren(...source.childNodes);
        return;
      }
    }
    const old = [...host.childNodes],
      available = new Map();
    for (const el of old) {
      const k = nodeKey(el);
      if (!available.has(k)) available.set(k, []);
      available.get(k).push(el);
    }
    const keep = new Set();
    let cursor = host.firstChild;
    for (const next of [...source.childNodes]) {
      const k = nodeKey(next);
      let el = available.get(k)?.shift() || cards.get(k);
      if (
        !el &&
        (next.nodeType === 3 ||
          next.matches("article,.thought") ||
          !next.childNodes.length)
      ) {
        host.insertBefore(next, cursor);
        continue;
      }
      if (!el) el = next.cloneNode(false);
      keep.add(el);
      if (el !== cursor) host.insertBefore(el, cursor);
      if (next.nodeType === 3) {
        if (el.data !== next.data) el.data = next.data;
      } else {
        for (const a of [...el.attributes])
          if (a.name !== "data-out" && !next.hasAttribute(a.name))
            el.removeAttribute(a.name);
        for (const a of next.attributes)
          if (el.getAttribute(a.name) !== a.value)
            el.setAttribute(a.name, a.value);
        if (
          !(el.matches("article,.thought") && el.isEqualNode(next)) &&
          !(
            el.matches("article") &&
            el.querySelector("input:focus:not([readonly])")
          )
        )
          sync(el, next);
      }
      cursor = el.nextSibling;
    }
    for (const el of old)
      if (!keep.has(el) && el.parentNode === host) el.remove();
  }
  sync(root, template.content);
  observeCards();
}
function frame() {
  const map = new Map();
  for (const el of document.querySelectorAll(
    "main article,#ideaGroups .thought",
  )) {
    if (
      el.hasAttribute("data-out") ||
      el.checkVisibility?.({ contentVisibilityAuto: true }) === false
    )
      continue;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    map.set(+(el.dataset.id || el.dataset.i), {
      el,
      rect,
      lane: el.closest("section")?.dataset.lane ?? "Idea",
      area: el.closest(".ideaGroup")?.dataset.area,
      note: el.querySelector(".activity")?.textContent,
      count: el.querySelector(".fileCount")?.textContent,
    });
  }
  return map;
}
let drawnProject,
  painting = false;
function repaint(fn) {
  if (painting) return fn();
  const change = drawnProject !== project;
  const bulk = $("#query").value !== repaint.query && tasks.length > 500;
  repaint.query = $("#query").value;
  if (change) syncMotion();
  const before = !bulk && !change && !away && moving() ? frame() : null;
  painting = true;
  try {
    fn();
  } finally {
    painting = false;
  }
  if (change && drawnProject) fadeIn($("main"));
  drawnProject = project;
  if (bulk && !change && !away) fadeIn($("main"), 110);
  if (!before) return;
  for (const { el } of before.values())
    for (const a of el.getAnimations()) if (a.id === "kg-move") a.cancel();
  const after = frame();
  for (const [id, item] of after) {
    const old = before.get(id),
      { el, rect } = item;
    if (rect.top > innerHeight + 100 || rect.bottom < -100) continue;
    if (!old) {
      fadeIn(el);
      continue;
    }
    if (old.lane !== item.lane && item.lane === "Completed") completeCard(el);
    if (item.note && item.note !== old.note)
      fadeIn(el.querySelector(".activity"));
    if (item.count && item.count !== old.count)
      play(
        el.querySelector(".fileCount"),
        [
          { transform: "translateY(5px)", opacity: 0 },
          { transform: "none", opacity: 1 },
        ],
        190,
      );
    const dx = old.rect.left - rect.left,
      dy = old.rect.top - rect.top;
    const scale = old.rect.width / rect.width;
    if (Math.abs(dx) + Math.abs(dy) > 1 || Math.abs(scale - 1) > 0.01) {
      const cross = old.lane !== item.lane || old.area !== item.area;
      if (cross && (old.lane === "Idea" || item.lane === "Idea")) {
        fly(el, old.rect, rect, 320);
        continue;
      }
      play(
        el,
        [
          {
            transformOrigin: "top left",
            transform:
              "translate(" + dx + "px," + dy + "px) scaleX(" + scale + ")",
            zIndex: 4,
          },
          { transformOrigin: "top left", transform: "none", zIndex: 4 },
        ],
        cross ? 320 : 210,
      );
    }
  }
}
function cleanup(anim, fn) {
  if (!anim) return fn();
  anim.finished.then(fn, fn);
}
function tick(el) {
  if (!detailed() || !el) return;
  const mark = document.createElement("span");
  mark.className = "tick";
  mark.setAttribute("aria-hidden", "true");
  mark.innerHTML =
    '<svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 12l5 5L20 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1"/></svg>';
  el.append(mark);
  play(
    mark.firstChild.firstChild,
    [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
    240,
    "draw",
  );
  cleanup(
    play(
      mark,
      [{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.77 }, { opacity: 0 }],
      720,
      "check",
    ),
    () => mark.remove(),
  );
}
function completeCard(el) {
  tick(el);
  pulse(el);
  const stats = $("#stats");
  play(
    stats,
    [{ transform: "translateY(4px)", color: "#75edbe" }, { transform: "none" }],
    310,
    "score",
    250,
  );
}
function ghost(el, rect) {
  const copy = el.cloneNode(true);
  for (const node of [copy, ...copy.querySelectorAll("*")]) {
    for (const a of [...node.attributes])
      if (a.name === "id" || a.name.startsWith("data-"))
        node.removeAttribute(a.name);
  }
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.classList.add("ghost");
  Object.assign(copy.style, {
    position: "fixed",
    pointerEvents: "none",
    margin: "0",
    left: rect.left + "px",
    top: rect.top + "px",
    width: rect.width + "px",
    height: rect.height + "px",
    zIndex: 12,
    overflow: "hidden",
  });
  document.body.append(copy);
  return copy;
}
// Scroll containers clip transformed descendants. Let a non-interactive
// copy travel between containers while the destination is already usable.
function fly(el, from, to, ms) {
  if (!detailed()) return fadeIn(el);
  const copy = ghost(el, to);
  const dx = from.left - to.left,
    dy = from.top - to.top;
  const anim = play(
    copy,
    [
      {
        transform: "translate(" + dx + "px," + dy + "px) scale(.96)",
        opacity: 0.75,
      },
      { transform: "none", opacity: 1 },
    ],
    ms,
    "travel",
  );
  const reveal = play(
    el,
    [{ opacity: 0 }, { opacity: 1 }],
    100,
    "reveal",
    ms - 90,
  );
  cleanup(anim, () => {
    copy.remove();
    reveal?.cancel();
  });
}
function online(ok) {
  document.body.classList.toggle("offline", !ok);
}
// Freeze the baseline once, including when a hidden tab polls for sound.
let away,
  returning = false;
function pauseBoard() {
  if (!away && snapshot.project === project)
    away = {
      project,
      rows: new Map(
        snapshot.tasks.map((t) => [t.id, t.eventCount ?? t.history.length]),
      ),
      conflicts: new Map(
        snapshot.tasks.map((t) => [t.id, JSON.stringify(t.conflicts)]),
      ),
    };
  document.body.classList.add("paused");
  for (const a of document.getAnimations())
    if (a.id.startsWith("kg-")) a.cancel();
}
function resumeBoard() {
  if (document.hidden) return;
  document.body.classList.remove("paused");
  if (!away || returning) return;
  returning = true;
  load().finally(() => {
    returning = false;
  });
}
function summarize(rows) {
  if (!away || document.hidden || document.body.classList.contains("paused"))
    return;
  const before = away;
  $("#recap").hidden = true;
  away = null;
  if (before.project !== project) return;
  const changed = rows.filter(
    (t) =>
      ((t.eventCount ?? t.history.length) !== (before.rows.get(t.id) || 0) ||
        JSON.stringify(t.conflicts) !== before.conflicts.get(t.id)) &&
      !["Idea", "ArchivedIdea", "Rejected"].includes(t.status),
  );
  if (!changed.length) return;
  const count = (fn) => changed.filter(fn).length;
  const entries = [
    [
      "✓ Ukończone",
      count(
        (t) =>
          t.status === "Completed" &&
          t.history
            .slice(before.rows.get(t.id) || 0)
            .some((h) => ["complete", "approve"].includes(h.action)),
      ),
    ],
    [
      "▶ Rozpoczęte",
      count(
        (t) =>
          t.status === "In Progress" &&
          t.history
            .slice(before.rows.get(t.id) || 0)
            .some((h) => h.action === "claim"),
      ),
    ],
    [
      "⚠ Wymaga uwagi",
      count(
        (t) => ["Blocked", "Review"].includes(t.status) || t.conflicts?.length,
      ),
    ],
  ];
  const box = $("#recap");
  box.hidden = false;
  $("#recapText").textContent =
    "Po powrocie · " +
    (entries
      .filter((x) => x[1])
      .map((x) => x.join(" "))
      .join("   ·   ") || "Zmienione karty " + changed.length);
  $("#recapText").onclick = () => {
    panel(
      "Zmiany od ostatniej wizyty",
      changed
        .map(
          (t) =>
            '<p><button data-return="' +
            t.id +
            '">#' +
            t.id +
            " · " +
            esc(t.title) +
            "</button> " +
            esc(t.status) +
            "</p>",
        )
        .join(""),
    );
    for (const btn of modal.querySelectorAll("[data-return]"))
      btn.onclick = () => {
        const t = tasks.find((x) => x.id === +btn.dataset.return);
        if (t?.status === "Inbox") inbox();
        else if (t) show(t);
      };
  };
  fadeIn(box);
  for (const t of changed) pulse($('main article[data-id="' + t.id + '"]'));
}
$("#clearRecap").onclick = () => ($("#recap").hidden = true);
window.addEventListener("blur", () => {
  if (!embed) pauseBoard();
});
window.addEventListener("focus", resumeBoard);
document.addEventListener("visibilitychange", () =>
  document.hidden ? pauseBoard() : resumeBoard(),
);
function revealTask(t) {
  const el = $('main article[data-id="' + t.id + '"]');
  if (el) {
    el.scrollIntoView({
      block: "nearest",
      behavior: detailed() ? "smooth" : "instant",
    });
    pulse(el, "#ffca73");
  }
  show(t);
}
function focusTransition(on) {
  const menu = $("#panels");
  if (on && detailed()) {
    const copy = ghost(menu, menu.getBoundingClientRect());
    copy.classList.add("menuGhost");
    cleanup(
      play(
        copy,
        [{ opacity: 1 }, { opacity: 0, transform: "translateX(-35px)" }],
        180,
      ),
      () => copy.remove(),
    );
  }
  render();
  if (!on)
    play(
      menu,
      [
        { transform: "translateX(-35px)", opacity: 0 },
        { transform: "none", opacity: 1 },
      ],
      215,
    );
  fadeIn($("#ideas"));
}
function saveEffect() {
  const el = $("#notice");
  if (!el.textContent.startsWith("Zapisano")) return;
  fadeIn(el);
  tick(el);
}
new MutationObserver((records) => {
  if (records.some((r) => [...r.addedNodes].some((n) => n.nodeType === 3)))
    saveEffect();
}).observe($("#notice"), { childList: true });
document.addEventListener("click", (e) => {
  const summary = e.target.closest("summary");
  if (!summary || e.defaultPrevented || !detailed()) return;
  const el = summary.parentElement;
  if (!el.matches("details")) return;
  const before = el.getBoundingClientRect().height;
  requestAnimationFrame(() => {
    if (!el.isConnected || !detailed()) return;
    const after = el.getBoundingClientRect().height;
    if (Math.abs(before - after) < 2) return;
    const animation = play(
      el,
      [
        { height: before + "px", overflow: "hidden" },
        { height: after + "px", overflow: "hidden" },
      ],
      185,
      "fold",
    );
    cleanup(animation, () => {
      if (el.open && el === ideasBox) renderIdeas();
    });
  });
});
function mergePreview(t, other) {
  if (!detailed() || !other || !$("#ideaDetail")) return;
  const pair = document.createElement("div");
  pair.className = "merge";
  pair.setAttribute("aria-hidden", "true");
  for (const [index, idea] of [t, other].entries()) {
    const card = document.createElement("span");
    card.textContent = idea.title;
    pair.append(card);
    play(
      card,
      [
        { transform: "translateX(" + (index ? 18 : -18) + "%)", opacity: 0 },
        { transform: "translateX(0)", opacity: 1, offset: 0.55 },
        { transform: "translateX(" + (index ? -34 : 34) + "%)", opacity: 0 },
      ],
      610,
    );
  }
  $("#ideaDetail").prepend(pair);
  cleanup(play(pair, [{ opacity: 1 }, { opacity: 1 }], 620, "merge"), () =>
    pair.remove(),
  );
}
function dragBegin(e, t) {
  const el = e.target.closest(".thought"),
    r = el.getBoundingClientRect();
  dragged = { t, project, el, dx: e.clientX - r.left, dy: e.clientY - r.top };
  e.dataTransfer.effectAllowed = "move";
  if (detailed()) {
    const copy = ghost(el, r);
    copy.style.transform = "rotate(-1.6deg)";
    copy.style.boxShadow = "0 12px 25px #0006";
    e.dataTransfer.setDragImage(copy, dragged.dx, dragged.dy);
    requestAnimationFrame(() => copy.remove());
  }
}
function dropSpace(active) {
  const lane = $("main section"),
    slot = $("#dropSpace");
  if (!!slot === active || !lane || !dragged) return;
  repaint(() => {
    if (!active) return slot.remove();
    const space = document.createElement("div");
    space.id = "dropSpace";
    space.textContent = "→ To Do";
    const { priority, id } = dragged.t;
    const next = [...lane.querySelectorAll("article")].find((el) => {
      const task = tasks.find((t) => t.id === +el.dataset.id);
      return (
        task &&
        (task.priority > priority ||
          (task.priority === priority && task.id > id))
      );
    });
    lane.insertBefore(space, next || lane.querySelector(":scope > small"));
  });
}
function dragEnd(e) {
  if (!dragged) return;
  const { el, dx, dy, dropped } = dragged;
  dropSpace(false);
  if (!dropped && detailed() && el.isConnected && e.clientX > 0) {
    const r = el.getBoundingClientRect();
    fly(el, { left: e.clientX - dx, top: e.clientY - dy }, r, 220);
  }
  dragged = null;
  $("main section")?.classList.remove("drop");
}
document.addEventListener("dragover", (e) => {
  if (dragged) dropSpace(e.target.closest("section") === $("main section"));
});
