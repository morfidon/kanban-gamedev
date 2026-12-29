let snapshot = {};
function studioDraw(r) {
  snapshot = r;
}
function addPanel(name, open) {
  const button = document.createElement("button");
  button.textContent = name;
  button.onclick = () => Promise.resolve().then(open).catch(fail);
  $("#panels").append(button);
}
function panel(name, body) {
  modal.innerHTML =
    "<header><b>" +
    esc(name) +
    '</b><button style="margin-left:auto" id="dismiss" aria-label="Zamknij">×</button></header><hr>' +
    body +
    '<p id="warning" role="alert"></p>';
  $("#dismiss").onclick = () => modal.close();
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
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
        await change(el.dataset.act, t, { note });
        inbox();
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
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api({
        op: "decisions",
        text: $("textarea").value.trim(),
        previous: snapshot.decisions,
      });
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
    '<form><input id="observation" autofocus required placeholder="Co się stało?" style="width:100%"><p><input id="screen" type="file" accept="image/png,image/jpeg"></p><footer><button class="primary">Zapisz</button></footer></form>',
  );
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const file = $("#screen").files[0];
      await api({
        op: "playtest",
        title: $("#observation").value,
        image: file ? await fileData(file) : undefined,
      });
      modal.close();
      await load();
    } catch (e) {
      fail(e);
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
    $("form").after(box);
  }
}
function ready(t) {
  return (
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
  for (const b of modal.querySelectorAll("[data-win]"))
    b.onclick = () => {
      modal.close();
      startCard(list.find((t) => t.id === +b.dataset.win));
    };
});
