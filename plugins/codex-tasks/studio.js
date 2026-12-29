let snapshot = {};
function studioDraw(r) {
  if (snapshot.project !== r.project) {
    setFeature(pref("feature"));
  }
  snapshot = r;
}
function addPanel(name, open) {
  const button = document.createElement("button");
  button.textContent = name;
  button.dataset.name = name;
  button.onclick = () => Promise.resolve().then(open).catch(fail);
  $("#panels").append(button);
}
function panel(name, body) {
  modal.setAttribute("aria-label", name);
  modal.innerHTML =
    "<header><b>" +
    esc(name) +
    '</b><button style="margin-left:auto" id="dismiss" aria-label="Zamknij">×</button></header><hr>' +
    body +
    '<p id="warning" role="alert"></p>';
  $("#dismiss").onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  (modal.querySelector("[autofocus]") || $("#dismiss")).focus({
    preventScroll: true,
  });
}
async function change(action, t, data = {}) {
  const r = await api({
    action,
    agent: "Ty",
    id: t?.id,
    version: t?.history.length,
    ...data,
  });
  await load();
  return r;
}
function inbox() {
  const items = tasks.filter((t) => t.status === "Inbox");
  panel(
    "Inbox",
    items
      .map(
        (
          t,
        ) => `<section><small>#${t.id} · ${esc(t.area)} · ${t.confidence ?? "—"}% pewności</small>
 <strong>${esc(t.title)}</strong><p>${esc(t.details)}</p>
 <small>Wpływ ${esc(t.impact)} · ryzyko ${esc(t.risk)} · trudność ${t.difficulty}/10</small>
 <p>${esc(
   t.history
     .filter((h) => h.action === "comment")
     .map((h) => h.note)
     .join("\n"),
 )}</p>${link(t.thread)}
 <footer data-card="${t.id}"><button data-act="reject">Odrzuć</button><button data-act="comment">Omów</button><button class="primary" data-act="accept">Akceptuj</button></footer></section><hr>`,
      )
      .join("") || "Brak nowych propozycji.",
  );
  for (const el of modal.querySelectorAll("[data-act]"))
    el.onclick = async () => {
      const t = tasks.find((x) => x.id === +el.parentNode.dataset.card);
      let note = "";
      if (el.dataset.act === "comment") {
        note = prompt("Pytanie lub uwaga do propozycji")?.trim();
        if (!note) return;
      }
      try {
        const top = modal.scrollTop;
        await change(el.dataset.act, t, { note });
        if (!modal.open || !el.isConnected) return;
        inbox();
        modal.scrollTop = top;
        modal
          .querySelector('[data-card="' + t.id + '"] [data-act="comment"]')
          ?.focus({ preventScroll: true });
      } catch (e) {
        fail(e);
      }
    };
}
addPanel("Inbox", inbox);
addPanel("Decyzje", () => {
  panel(
    "Decyzje projektu",
    '<form><label>Jedna decyzja na wiersz<textarea rows="10" required>' +
      esc(snapshot.decisions || "") +
      '</textarea></label><footer><button class="primary">Zapisz</button></footer></form>',
  );
  $("textarea").required = false;
  const base = snapshot.decisions;
  const clearDraft = trackDraft(
    modal.querySelector("form"),
    "decisions",
    "textarea",
    base,
  );
  $("textarea").focus();
  modal.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api({
        op: "decisions",
        text: $("textarea").value.trim(),
        previous: base,
      });
      clearDraft();
      modal.close();
      await load();
    } catch (e) {
      fail(e);
    }
  };
});
async function displayPhoto(photo, after) {
  try {
    const { data } = await api({ op: "photo", photo });
    const img = new Image();
    img.style.width = "100%";
    img.alt = "Playtest";
    img.src =
      "data:image/" +
      (data.startsWith("/9j") ? "jpeg" : "png") +
      ";base64," +
      data;
    after.after(img);
  } catch (e) {
    fail(e);
  }
}
function fileData(file) {
  return new Promise((ok, no) => {
    const reader = new FileReader();
    reader.onload = () => ok(reader.result.split(",")[1]);
    reader.onerror = () => no(reader.error);
    reader.readAsDataURL(file);
  });
}
function playtest() {
  panel(
    "Playtest",
    '<form><input id="observation" aria-label="Obserwacja z gry" autofocus required placeholder="Co się stało?" style="width:100%"><p><input id="screen" aria-label="Zrzut ekranu" type="file" accept="image/png,image/jpeg"></p><footer><button class="primary">Zapisz</button></footer></form>',
  );
  const form = modal.querySelector("form"),
    clearDraft = trackDraft(form, "playtest", "#observation");
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.getAttribute("aria-busy") === "true") return;
    busy(form, true);
    try {
      const file = $("#screen").files[0];
      await api({
        op: "playtest",
        title: $("#observation").value,
        image: file ? await fileData(file) : undefined,
      });
      clearDraft();
      modal.close();
      await load();
    } catch (e) {
      fail(e);
    } finally {
      busy(form, false);
    }
  };
}
addPanel("Playtest", playtest);
function followup(t) {
  const box = document.createElement("div");
  for (const q of t.checks || []) {
    if (tasks.some((x) => x.source === t.id && x.details === q.title)) continue;
    const b = document.createElement("button");
    b.textContent = "+ " + q.title;
    b.style.marginBottom = "8px";
    b.onclick = async () => {
      b.disabled = true;
      try {
        await change("add", null, {
          source: t.id,
          title: "Sprawdź " + q.area + " · #" + t.id + " " + t.title,
          details: q.title,
          area: q.area,
        });
        b.remove();
      } catch (e) {
        b.disabled = false;
        fail(e);
      }
    };
    box.append(b);
  }
  if (box.children.length) {
    box.insertAdjacentHTML("afterbegin", "<h3>Co jeszcze sprawdzić?</h3>");
    modal.querySelector("form").after(box);
  }
}
function ready(t) {
  return (
    !t.audit &&
    t.status === "To Do" &&
    t.depends.every(
      (i) => tasks.find((x) => x.id === i)?.status === "Completed",
    )
  );
}
function quickWins() {
  return tasks
    .filter(
      (t) =>
        ready(t) &&
        t.risk === "low" &&
        t.confidence >= 85 &&
        t.difficulty <= 3 &&
        ["high", "medium"].includes(t.impact),
    )
    .sort((a, b) => a.priority - b.priority || a.difficulty - b.difficulty);
}
addPanel("Quick Wins", () => {
  const list = quickWins();
  panel(
    "Quick Wins",
    list
      .map(
        (t) =>
          `<p><button class="launch" data-win="${t.id}">Start</button><small>#${t.id} · ${t.confidence}% · ${t.difficulty}/10</small><br>${esc(t.title)}</p><hr>`,
      )
      .join("") || "Brak gotowych kart o niskim ryzyku i pewności ≥ 85%.",
  );
  if (list.length)
    modal.querySelector("header").after(
      Object.assign(document.createElement("button"), {
        textContent: "Uruchom serię",
        onclick: () => batch(list.slice(0, 15)),
      }),
    );
  for (const b of modal.querySelectorAll("[data-win]"))
    b.onclick = () => {
      modal.close();
      startCard(list.find((t) => t.id === +b.dataset.win));
    };
});
function comparison(t) {
  const box = document.createElement("details");
  box.open = !!t.pair;
  box.innerHTML =
    '<summary>Przed / po</summary><div id="compare"></div><div class="pair"><label>Przed<input type="file" id="before" accept="image/png,image/jpeg"></label><label>Po<input type="file" id="after" accept="image/png,image/jpeg"></label></div><button id="pair">Porównaj</button>';
  modal.querySelector("form").after(box);
  $("#pair").onclick = async () => {
    try {
      const files = [$("#before"), $("#after")].map((e) => e.files[0]);
      if (files.some((x) => !x)) throw Error("Wybierz oba obrazy.");
      const [before, after] = await Promise.all(files.map(fileData));
      await change("pair", t, { before, after });
      show(tasks.find((x) => x.id === t.id));
    } catch (e) {
      fail(e);
    }
  };
  if (t.pair) {
    const target = $("#compare");
    target.innerHTML =
      '<div style="position:relative"><span id="base"></span><span id="top" style="position:absolute;inset:0;clip-path:inset(0 50% 0 0)"></span></div><input type="range" aria-label="Przed i po" style="width:100%" value="50">';
    const top = $("#top");
    displayPhoto(t.pair[1], $("#base"));
    const holder = document.createElement("span");
    top.append(holder);
    displayPhoto(t.pair[0], holder);
    target.querySelector("input").oninput = (e) =>
      (top.style.clipPath = "inset(0 " + (100 - e.target.value) + "% 0 0)");
  }
}
async function batch(wins) {
  panel("Kolejka", '<div id="jobs">Ładowanie…</div>');
  const target = $("#jobs");
  async function status() {
    const { queue: q } = await api({ op: "queueStatus" });
    if (!target.isConnected || !modal.open) return;
    if (q && (q.active || !wins)) {
      target.innerHTML =
        q.jobs
          .map((j) => "<p>#" + j.id + " · " + esc(j.state) + "</p>")
          .join("") +
        (q.active
          ? '<button id="stopQueue">Wstrzymaj kolejne</button>'
          : '<button id="resetQueue">Nowa seria</button>');
      if (q.active) {
        $("#stopQueue").onclick = () => api({ op: "queueStop" }).catch(fail);
        setTimeout(() => {
          if (modal.open && target.isConnected) status().catch(fail);
        }, 2500);
      } else {
        const waiting = q.jobs.filter(
          (j) => j.state === "Wstrzymano po restarcie",
        );
        const remaining = waiting
          .map((j) =>
            tasks.find(
              (t) =>
                t.id === j.id && ready(t) && t.history.length === j.version,
            ),
          )
          .filter(Boolean);
        if (remaining.length)
          $("#resetQueue").textContent =
            "Wybierz pozostałe (" + remaining.length + ")";
        $("#resetQueue").onclick = () => batch(remaining).catch(fail);
      }
      return;
    }
    const { models, cwd, valid } = await api({ op: "models" });
    if (!valid && target.isConnected) return settings(false, () => batch(wins));
    if (!target.isConnected || !modal.open) return;
    const list = wins?.length ? wins : tasks.filter(ready);
    target.innerHTML = `<form>
 <label>Model<select name="model">${models.map((m) => '<option value="' + esc(m.id) + '" ' + (m.default ? "selected" : "") + ">" + esc(m.label) + "</option>").join("")}</select></label>
 <div class="pair"><label>Równocześnie<select name="parallel"><option>2</option><option>1</option></select></label><label>Stop po błędach<input required name="limit" type="number" value="3" min="1" max="15"></label></div>
 <label class="flag"><input type="checkbox" checked id="lowOnly">Tylko niskie ryzyko</label>
 <div id="batchCards"></div><p><small>Do 15 kart · osobne worktree · bez scalania · wynik do Review</small></p><button class="primary">Uruchom serię</button></form>`;
    function choices() {
      $("#batchCards").innerHTML =
        list
          .filter((t) => !$("#lowOnly").checked || t.risk === "low")
          .map(
            (t) =>
              '<label class="flag"><input name="ids" type="checkbox" ' +
              (wins?.length ? "checked" : "") +
              ' value="' +
              t.id +
              '">#' +
              t.id +
              " " +
              esc(t.title) +
              "</label>",
          )
          .join("") || "<small>Brak gotowych kart w filtrze.</small>";
    }
    choices();
    $("#lowOnly").onchange = choices;
    modal.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      const form = new FormData(e.target);
      const jobs = form.getAll("ids").map((id) => ({
        id: +id,
        version: list.find((t) => t.id === +id).history.length,
      }));
      if (!jobs.length || jobs.length > 15)
        return fail(Error("Wybierz 1–15 zadań."));
      try {
        await api({
          op: "queueStart",
          jobs,
          cwd,
          model: form.get("model"),
          parallel: +form.get("parallel"),
          limit: +form.get("limit"),
          lowOnly: $("#lowOnly").checked,
        });
        await batch();
      } catch (e) {
        fail(e);
      }
    };
  }
  await status();
}
addPanel("Kolejka", () => batch());
addPanel("Niedokończone", () => {
  panel(
    "Audyt gry",
    '<form><label>Ostatnie commity<input type="number" min="1" max="100" required value="30"></label><button class="primary">Przygotuj audyt</button></form>',
  );
  modal.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const audit = +modal.querySelector("form input").value;
      const { selected } = await change("add", null, {
        audit,
        title: "Audyt niedokończonych funkcji · " + audit + " commitów",
        area: "Audyt",
        details:
          "Porównaj aktualny kod, TODO, FIXME i zakończone zadania. Tylko odczyt.",
      });
      modal.close();
      await startCard(tasks.find((t) => t.id === selected));
    } catch (e) {
      fail(e);
    }
  };
});
let feature = "";
addPanel("Funkcje", () => {
  const groups = new Map();
  for (const t of tasks.filter(
    (x) => x.feature && !["Rejected", "Inbox"].includes(x.status),
  )) {
    if (!groups.has(t.feature)) groups.set(t.feature, []);
    groups.get(t.feature).push(t);
  }
  panel(
    "Postęp funkcji",
    [...groups.entries()]
      .map(([key, list]) => {
        const count = list.filter((t) => t.status === "Completed").length;
        return (
          '<button style="text-align:left;width:100%" data-feature="' +
          esc(key) +
          '">' +
          esc(key) +
          " · " +
          count +
          "/" +
          list.length +
          '<progress style="width:100%;accent-color:#75edbe" value="' +
          count +
          '" max="' +
          list.length +
          '"></progress></button><p>' +
          esc(
            list
              .filter((t) => t.status !== "Completed")
              .map((t) => "#" + t.id + " " + t.title)
              .join("\n"),
          ) +
          "</p>"
        );
      })
      .join("") || "Wpisz nazwę funkcji na karcie zadania.",
  );
  for (const el of modal.querySelectorAll("[data-feature]"))
    el.onclick = () => {
      modal.close();
      setFeature(el.dataset.feature);
      render();
    };
});
function setFeature(value) {
  feature = value;
  remember("feature", value);
  $("#filtered")?.remove();
  if (!value) return;
  const chip = document.createElement("button");
  chip.id = "filtered";
  chip.textContent = value + " ×";
  chip.onclick = () => {
    setFeature("");
    render();
  };
  $("nav").append(chip);
}
function benchmarks() {
  const metrics = {
    fps: "FPS",
    low: "1% low",
    ram: "RAM MB",
    draw: "Draw calls",
  };
  const series = snapshot.benchmarks || [];
  const rows = series.map((m, i) => {
    const previous = series.slice(i + 1).find((p) => p.scenario === m.scenario);
    const changes = Object.entries(metrics)
      .filter(([k]) => m[k] != null)
      .map(([k, label]) => {
        const delta =
          previous?.[k] != null ? +(m[k] - previous[k]).toFixed(2) : null;
        const worse = ["ram", "draw"].includes(k) ? delta > 0 : delta < 0;
        return (
          "<span>" +
          label +
          ' <strong style="display:inline">' +
          m[k] +
          "</strong>" +
          (delta
            ? '<span style="color:' +
              (worse ? "#ffa77c" : "#75edbe") +
              '"> ' +
              (delta > 0 ? "+" : "") +
              delta +
              "</span>"
            : "") +
          "</span>"
        );
      });
    return (
      "<hr><small>" +
      esc(new Date(m.at).toLocaleString("pl")) +
      " " +
      (m.id ? " · #" + m.id : "") +
      "</small><strong>" +
      esc(m.scenario) +
      '</strong><div class="pair">' +
      changes.join("") +
      "</div><small>" +
      esc(m.commit) +
      "</small>"
    );
  });
  panel(
    "Wydajność",
    '<form><label>Scenariusz<input name="scenario" required placeholder="Zapis · trasa · sprzęt · ustawienia" list="runs"></label><datalist id="runs">' +
      [...new Set(series.map((m) => m.scenario))]
        .map((x) => "<option>" + esc(x) + "</option>")
        .join("") +
      '</datalist><div class="pair">' +
      Object.entries(metrics)
        .map(
          ([k, label]) =>
            "<label>" +
            label +
            '<input type="number" step="any" min="0" name="' +
            k +
            '"></label>',
        )
        .join("") +
      '<label>Karta #<input name="id" type="number" min="1"></label><label>Commit<input name="commit" placeholder="Bieżący"></label></div><footer><button class="primary">Zapisz pomiar</button></footer></form>' +
      rows.join(""),
  );
  const form = modal.querySelector("form");
  const clear = trackDraft(form, "measurement", "input[name]");
  form.querySelector("input").focus();
  form.onsubmit = async (e) => {
    if (form.getAttribute("aria-busy") === "true") {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.target));
    for (const k of [...Object.keys(metrics), "id"])
      if (fields[k]) fields[k] = Number(fields[k]);
      else delete fields[k];
    try {
      busy(form, true);
      await change("measure", null, fields);
      clear();
      if (!form.isConnected || !modal.open) return;
      benchmarks();
    } catch (err) {
      fail(err);
    } finally {
      busy(form, false);
    }
  };
}
addPanel("Wydajność", benchmarks);
function settings(create = false, after) {
  const current = create ? { cwd: "", valid: false, env: "" } : snapshot;
  const previous = JSON.stringify({
    cwd: current.cwd,
    valid: current.valid,
    env: current.env,
  });
  panel(
    create ? "Nowy projekt" : project,
    `<form>
 ${create ? '<label>Nazwa<input id="name" required autofocus></label>' : ""}
 <label>Folder gry<input id="path" required placeholder="D:\\Gry\\Projekt" value="${esc(current.cwd)}"></label>
 ${!create && !current.valid ? "<p>Wskaż istniejący folder gry.</p>" : ""}
 <details ${current.env ? "open" : ""}><summary>Codex Cloud</summary><label>ID środowiska<input id="env" value="${esc(current.env)}"></label></details>
 <footer><button class="primary">Zapisz</button></footer></form>`,
  );
  if (!create) {
    const options = document.createElement("div");
    options.innerHTML =
      '<label class="flag"><input type="checkbox" id="dense">Widok kompaktowy</label><label class="flag" title="Korzysta z limitu Codexa"><input type="checkbox" id="autoPref">Kategoria AI dla pomysłów</label><label class="flag"><input type="checkbox" id="sound">Dźwięk nowych alertów</label>';
    modal.querySelector("form").after(options);
    const select = document.createElement("label");
    select.innerHTML =
      'Animacje<select id="motion">' +
      Object.entries(modes)
        .map(([v, n]) => '<option value="' + v + '">' + n + "</option>")
        .join("") +
      "</select><small>Systemowe ograniczenie ruchu wyłącza animacje.</small>";
    options.append(select);
    $("#motion").value = pref("motion", "subtle");
    $("#motion").onchange = (e) => {
      remember("motion", e.target.value);
      syncMotion();
    };
    $("#dense").checked = pref("dense") === "1";
    $("#dense").onchange = (e) => {
      remember("dense", +e.target.checked);
      document.body.classList.toggle("dense", e.target.checked);
    };
    $("#autoPref").checked = $("#autoIdeas").checked;
    $("#autoPref").onchange = () => {
      $("#autoIdeas").click();
      renderIdeas();
    };
    $("#sound").checked = pref("sound") === "1";
    $("#sound").onchange = (e) => {
      remember("sound", +e.target.checked);
      enableAudio();
    };
  }
  const form = modal.querySelector("form");
  const clear = trackDraft(
    form,
    create ? "new-project" : "settings",
    "input",
    previous,
  );
  if (create || !current.valid) form.querySelector("input").focus();
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (form.getAttribute("aria-busy") === "true") return;
    busy(form, true);
    try {
      const name = create ? $("#name").value.trim() : project;
      if (create && (snapshot.projects.includes(name) || name === project))
        throw Error("Projekt już istnieje.");
      await api({
        op: "configure",
        project: name,
        cwd: $("#path").value.trim(),
        env: $("#env").value.trim(),
        previous,
      });
      clear();
      modal.close();
      project = name;
      previousViewReset();
      await load();
      if (after) await after();
    } catch (err) {
      fail(err);
    } finally {
      busy(form, false);
    }
  };
}
function previousViewReset() {
  previous = "";
  $("#areas").value = "";
  $("#query").value = "";
}
$("#settings").onclick = () => settings();
$("#newProject").onclick = pickProject;
async function pickProject() {
  panel(
    "Ostatnie projekty Codexa",
    '<input autofocus type="search" id="recentSearch" placeholder="Szukaj nazwy lub ścieżki…" aria-label="Szukaj projektu"><div id="recentList">Pobieram projekty…</div><button id="manual">+ Inny folder</button>',
  );
  const list = $("#recentList"),
    search = $("#recentSearch");
  $("#manual").onclick = () => settings(true);
  try {
    const { recent } = await api({ op: "recent" });
    if (!list.isConnected) return;
    function renderList() {
      const q = search.value.toLowerCase().trim();
      list.replaceChildren();
      for (const entry of recent) {
        const name = entry.project || entry.name;
        if (![name, entry.cwd].join(" ").toLowerCase().includes(q)) continue;
        const b = document.createElement("button");
        b.className = "recentRow";
        const date = new Date(entry.updatedAt * 1000);
        const days = Math.round(
          (new Date().setHours(0, 0, 0, 0) - date.setHours(0, 0, 0, 0)) /
            86400000,
        );
        const label = !entry.updatedAt
          ? ""
          : days === 0
            ? "Dzisiaj"
            : days === 1
              ? "Wczoraj"
              : date.toLocaleDateString("pl-PL");
        b.innerHTML =
          "<strong>" +
          esc(name) +
          "</strong><time>" +
          label +
          "</time><small>" +
          esc(entry.cwd) +
          "</small>";
        b.onclick = async () => {
          if (list.inert) return;
          list.inert = true;
          try {
            const r = await api({ op: "selectProject", cwd: entry.cwd });
            if (!list.isConnected || !modal.open) return;
            modal.close();
            project = r.project;
            previousViewReset();
            await load();
          } catch (err) {
            list.inert = false;
            fail(err);
          }
        };
        list.append(b);
      }
      if (!list.children.length)
        list.textContent = q
          ? "Brak wyników."
          : "Brak lokalnych projektów w historii Codexa.";
    }
    search.oninput = renderList;
    search.onkeydown = (e) => {
      if (e.key === "Enter") list.querySelector("button")?.click();
    };
    renderList();
  } catch (e) {
    if (list.isConnected)
      list.textContent =
        "Historia Codexa jest niedostępna. Możesz dodać folder ręcznie.";
  }
}
function cloudLink(id) {
  return /^task_[a-zA-Z0-9_-]+$/.test(id)
    ? '<a target="_blank" rel="noopener" href="https://chatgpt.com/codex/tasks/' +
        id +
        '">Otwórz Cloud ↗</a>'
    : "";
}
