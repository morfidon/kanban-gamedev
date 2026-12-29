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
