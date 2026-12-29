const ideasBox = $("#peek"),
  ideaInput = $("#thought"),
  ideaList = () =>
    snapshot.tasks?.filter(
      (t) => t.status === "Idea" || t.status === "ArchivedIdea",
    ) || [];
let ideaFilter = "",
  archive = false,
  ideaProject,
  openIdeaId,
  ideaRevision;
function waiting(t) {
  return t.pendingAI && Date.now() - Date.parse(t.history.at(-1).at) < 120000;
}
function ideaState() {
  const idea = ideaList().find((t) => t.id === openIdeaId);
  if (
    idea &&
    modal.open &&
    $("#ideaDetail") &&
    ideaRevision !== idea.history.length &&
    !$("#ideaEdit")
  )
    ideaDetail(idea);
}
let fullIdeas = false;
function fullView(on) {
  fullIdeas = on;
  archive = false;
  ideaFilter = pref("category");
  ideasBox.open = true;
  renderIdeas();
}
$("#allIdeas").onclick = () => fullView(!fullIdeas);
ideasBox.ontoggle = () => {
  remember("peek", +ideasBox.open);
  if (!ideasBox.open) {
    fullIdeas = false;
    archive = false;
  }
  renderIdeas();
};
function renderIdeas() {
  repaint(paintIdeas);
}
function paintIdeas() {
  if (ideaProject !== project) {
    ideaProject = project;
    fullIdeas = false;
    ideasBox.open = pref("peek") === "1";
    archive = false;
    ideaFilter = pref("category");
    try {
      ideaInput.value = sessionStorage.getItem("thought:" + project) || "";
      $("#autoIdeas").checked =
        localStorage.getItem("autoIdeas:" + project) !== "off";
    } catch {}
  }
  const ideas = ideaList();
  ideaInput.title = $("#autoIdeas").checked
    ? "Kategoria AI włączona · zmień w ustawieniach"
    : "Zapis bez kategoryzacji AI";
  const active = ideas.filter((t) => t.status === "Idea");
  $("#inspire").hidden = $("#revisit").hidden = archive || !active.length;
  $("#inspire").disabled = !active.some((t) => !waiting(t));
  $("#ideasCount").textContent = active.length;
  $("#archive").textContent = archive ? "Wróć do pomysłów" : "Archiwum";
  $("#archive").hidden = !archive && ideas.length === active.length;
  const items = archive
    ? ideas.filter((t) => t.status === "ArchivedIdea")
    : active;
  const categories = [...new Set(items.map((t) => t.area))].sort((a, b) =>
    a.localeCompare(b, "pl"),
  );
  if (!categories.includes(ideaFilter)) ideaFilter = "";
  $("#ideaFilter").innerHTML =
    '<option value="">Wszystkie kategorie</option>' +
    categories.map((c) => "<option>" + esc(c) + "</option>").join("");
  $("#ideaFilter").value = ideaFilter;
  const q = $("#query").value.toLowerCase().trim();
  let list = items.filter(
    (t) =>
      (!ideaFilter || ideaFilter === t.area) &&
      [t.title, t.area].join(" ").toLowerCase().includes(q),
  );
  $("#allIdeas").textContent = fullIdeas
    ? "Pokaż ostatnie"
    : "Zobacz wszystkie (" + active.length + ")";
  $("#allIdeas").hidden = !ideas.length;
  $("#ideas").classList.toggle("full", fullIdeas);
  if (!fullIdeas)
    list = active
      .filter((t) => [t.title, t.area].join(" ").toLowerCase().includes(q))
      .sort((a, b) => b.id - a.id)
      .slice(0, 3);
  const buckets = new Map(categories.map((c) => [c, []]));
  for (const row of list) buckets.get(row.area)?.push(row);
  const grouped = [...buckets].filter(([, rows]) => rows.length);
  for (const [, rows] of grouped)
    rows.sort((a, b) => Number(!!b.star) - Number(!!a.star) || b.id - a.id);
  patchList(
    $("#ideaGroups"),
    grouped
      .map(
        ([area, rows]) =>
          '<div class="ideaGroup" data-area="' +
          esc(area) +
          '"><h3>' +
          areaBadge(area) +
          " <small>" +
          rows.length +
          "</small></h3>" +
          rows
            .map(
              (t) => `<div class="thought" draggable="true" data-i="${t.id}">
 <button data-idea="open" class="ideaText">${t.star ? "★ " : ""}${esc(t.title)}</button>
 ${waiting(t) ? '<small class="sorting">' + (t.pendingAI === "sort" ? "AI dobiera kategorię…" : "AI rozwija pomysł…") + "</small>" : t.aiError || t.pendingAI ? "<small>AI niedostępne · zapisano lokalnie</small>" : ""}
 <div>${archive ? '<button data-idea="restoreIdea">Przywróć</button>' : '<button data-idea="expand">' + (t.variants ? "3 warianty" : "Rozwiń") + '</button><button data-idea="promote">→ To Do</button>'}</div></div>`,
            )
            .join("") +
          "</div>",
      )
      .join(""),
  );
  $("#ideaControls").hidden = !fullIdeas || !ideas.length;
  $("#ideaFilter").hidden = categories.length < 2 && !ideaFilter;
  ideaState();
}
async function ideaAct(t, action, data = {}, detail = false, onSaved) {
  try {
    const name = project;
    const originPanel = $("#ideaDetail");
    const result = await api({
      action,
      project: name,
      id: t.id,
      version: t.history.length,
      agent: "Ty",
      ...data,
    });
    onSaved?.();
    if (name !== project) return;
    if (modal.open && $("#ideaDetail") && !detail) modal.close();
    if (action === "promote") {
      setFeature("");
      $("#areas").value = "";
      $("#query").value = "";
      saveFilters();
      archive = false;
    }
    await load();
    if (
      detail &&
      project === name &&
      (!originPanel || (modal.open && openIdeaId === t.id))
    ) {
      ideaDetail(ideaList().find((x) => x.id === t.id) || result.tasks[0]);
      if (data.source)
        mergePreview(
          t,
          ideaList().find((x) => x.id === data.source),
        );
      if (action === "starIdea")
        play(
          $('[data-choice="starIdea"]'),
          [
            { transform: "scale(.8)" },
            { transform: "scale(1.25)" },
            { transform: "none" },
          ],
          250,
        );
    }
  } catch (e) {
    fail(e);
    await load();
  }
}
$("#inspire").onclick = () => {
  const items = ideaList().filter((t) => t.status === "Idea" && !waiting(t));
  const t = items[Math.floor(Math.random() * items.length)];
  if (t) {
    if (t.variants) ideaDetail(t);
    else ideaAct(t, "expandIdea", {}, true);
  }
};
$("#revisit").onclick = () => {
  const oldest = ideaList()
    .filter((t) => t.status === "Idea")
    .sort((a, b) => a.history.at(-1).at.localeCompare(b.history.at(-1).at))
    .slice(0, 10);
  const index = Number(pref("revisit", "0")) % oldest.length;
  if (oldest[index]) {
    remember("revisit", index + 1);
    ideaDetail(oldest[index]);
  }
};
function analysisHtml(a, others) {
  if (!a) return "";
  const same = others.filter((t) => a.similar.includes(t.id)),
    partner = others.find((t) => t.id === a.partner);
  const facts = [
    ["Wartość", a.value],
    ["Koszt", a.cost],
    ["Ryzyko", a.risk],
    ["Spójność", a.fit],
  ]
    .filter((x) => x[1])
    .map(([k, v]) => "<p><small>" + k + "</small><br>" + esc(v) + "</p>")
    .join("");
  return (
    (facts
      ? "<details><summary>Ocena AI</summary>" + facts + "</details>"
      : "") +
    (same.length
      ? "<p>Podobne · " +
        same
          .map(
            (t) =>
              '<button data-related="' +
              t.id +
              '">' +
              esc(t.title) +
              "</button>",
          )
          .join(" ") +
        "</p>"
      : "") +
    (partner
      ? "<p>Połącz z „" +
        esc(partner.title) +
        "” · " +
        esc(a.reason) +
        '</p><button id="partner">Rozwiń połączenie</button>'
      : "")
  );
}
function ideaDetail(t) {
  openIdeaId = t.id;
  ideaRevision = t.history.length;
  const busy = waiting(t);
  const disabled = busy ? "disabled" : "";
  const others = ideaList().filter((x) => x.id !== t.id && x.status === "Idea");
  const match = others.length
    ? '<details><summary>Połącz z innym pomysłem</summary><label><select id="combine"><option value="">Tylko ten pomysł</option>' +
      others
        .map(
          (x) =>
            '<option value="' +
            x.id +
            '">' +
            esc(x.title.slice(0, 95)) +
            "</option>",
        )
        .join("") +
      '</select></label><button data-choice="combine" ' +
      disabled +
      ">Rozwiń razem</button></details>"
    : "";
  const areas = [
    ...new Set([
      t.area,
      ...snapshot.tasks.map((x) => x.area),
      "Eksploracja",
      "Automatyzacja",
      "Kooperacja",
      "UI / UX",
      "Logistyka",
      "Budowanie",
      "Audio",
      "Progresja",
      "Wydajność",
    ]),
  ];
  panel(
    "Pomysł #" + t.id,
    `<div id="ideaDetail">
 <p>${esc(t.title)}</p>
 ${t.title !== t.original ? "<details><summary>Oryginał</summary><p>" + esc(t.original) + "</p></details>" : ""}
 ${
   t.status === "ArchivedIdea"
     ? '<button data-choice="restoreIdea">Przywróć</button>'
     : `
 <footer><button aria-label="Ulubione" aria-pressed="${!!t.star}" title="Ulubione" data-choice="starIdea" ${disabled}>${t.star ? "★" : "☆"}</button><button data-choice="edit">Edytuj</button><button data-choice="archiveIdea">Archiwizuj</button><button class="primary" data-choice="promote">→ To Do</button></footer>
 <hr>${match}<small>${esc(t.area)}</small> <button data-choice="sortIdea" ${disabled}>Dobierz kategorię</button>
 <button data-choice="expandIdea" ${disabled}>${t.variants ? "Inne warianty" : "Rozwiń z AI"}</button>
 ${t.companion ? "<p>Drugi pomysł · " + esc(t.companion) + "</p>" : ""}${busy ? "<p>Codex pracuje…</p>" : t.aiError || t.pendingAI ? "<p>Nie udało się uzyskać odpowiedzi. Sprawdź logowanie do Codexa i ponów.</p>" : ""}
 ${analysisHtml(t.analysis, others)} ${(t.variants || []).map((v, i) => `<hr><small>${["Prototyp", "Pełna wersja", "Alternatywa"][i]}</small><strong>${esc(v.title)}</strong><p>${esc(v.details)}</p><p>Test · ${esc(v.test)}</p><button data-choice="promote" data-v="${i}">Wybierz i przenieś →</button>`).join("")}`
 }</div>`,
  );
  if (t.variants) fadeIn($("#ideaDetail"));
  for (const el of modal.querySelectorAll("[data-related]"))
    el.onclick = () =>
      ideaDetail(others.find((x) => x.id === +el.dataset.related));
  if ($("#partner"))
    $("#partner").onclick = () =>
      ideaAct(t, "expandIdea", { source: t.analysis.partner }, true);
  for (const button of modal.querySelectorAll("[data-choice]"))
    button.onclick = () => {
      const action = button.dataset.choice;
      if (action === "combine") {
        const source = +$("#combine").value;
        if (!source) return fail(Error("Wybierz drugi pomysł."));
        return ideaAct(t, "expandIdea", { source }, true);
      }
      if (action === "edit") {
        $("#ideaDetail").innerHTML =
          '<form id="ideaEdit"><label>Pomysł<textarea required rows="4" maxlength="3000">' +
          esc(t.title) +
          '</textarea></label><label>Kategoria<input required maxlength="60" list="ideaAreas" value="' +
          esc(t.area) +
          '"></label><datalist id="ideaAreas">' +
          areas.map((x) => "<option>" + esc(x) + "</option>").join("") +
          '</datalist><button class="primary">Zapisz</button></form>';
        const clear = trackDraft(
          $("#ideaEdit"),
          "idea-" + t.id,
          "textarea,input",
          t.history.length,
        );
        $("#ideaEdit textarea").focus();
        $("#ideaEdit").onsubmit = (e) => {
          e.preventDefault();
          ideaAct(
            t,
            "editIdea",
            {
              title: $("#ideaEdit textarea").value,
              area: $("#ideaEdit input").value,
            },
            true,
            clear,
          );
        };
        return;
      }
      ideaAct(
        t,
        action,
        button.dataset.v == null ? {} : { variant: +button.dataset.v },
        ["expandIdea", "sortIdea", "starIdea"].includes(action),
      );
    };
}
$("#ideaGroups").onclick = (e) => {
  const b = e.target.closest("button[data-idea]");
  if (!b) return;
  const t = ideaList().find((x) => x.id === +b.closest("[data-i]").dataset.i);
  if (!t) return;
  const action = b.dataset.idea;
  if (action === "open" || (action === "expand" && (t.pendingAI || t.variants)))
    ideaDetail(t);
  else if (action === "expand") ideaAct(t, "expandIdea", {}, true);
  else ideaAct(t, action);
};
$("#ideaFilter").onchange = (e) => {
  ideaFilter = e.target.value;
  remember("category", ideaFilter);
  renderIdeas();
};
$("#archive").onclick = () => {
  archive = !archive;
  ideaFilter = "";
  renderIdeas();
};
ideaInput.oninput = () => {
  try {
    sessionStorage.setItem("thought:" + project, ideaInput.value);
  } catch {}
};
$("#autoIdeas").onchange = (e) => {
  try {
    localStorage.setItem(
      "autoIdeas:" + project,
      e.target.checked ? "on" : "off",
    );
  } catch {}
};
$("#captureIdea").onsubmit = async (e) => {
  e.preventDefault();
  const title = ideaInput.value.trim(),
    name = project,
    submit = $("#saveIdea");
  if (!title || submit.disabled) return;
  submit.disabled = true;
  try {
    const origin = ideaInput.getBoundingClientRect();
    const saved = await api({
      action: "idea",
      title,
      agent: "Ty",
      auto: $("#autoIdeas").checked,
    });
    if (project !== name) return;
    if (ideaInput.value.trim() === title) {
      ideaInput.value = "";
      ideaInput.oninput();
    }
    archive = false;
    ideaFilter = "";
    remember("category", "");
    $("#query").value = "";
    saveFilters();
    ideasBox.open = true;
    ideaInput.focus();
    await load();
    const el = $('[data-i="' + saved.selected + '"]');
    if (project === name && el?.offsetWidth)
      fly(el, origin, el.getBoundingClientRect(), 230);
  } catch (err) {
    fail(err);
  } finally {
    submit.disabled = false;
  }
};
