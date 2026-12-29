const rules = [
  [
    /pociąg|train|huta|transport|taśm|logist|surow|magazyn/i,
    "Logistyka",
    "Czy przy pełnym odbiorniku surowce pozostają w systemie, a gracz widzi przyczynę zatrzymania?",
  ],
  [
    /zapis|save|ekwipun|budow|pociąg|plan[eę]t|odblok|inventor/i,
    "Zapis",
    "Czy postęp przetrwał ponowne wczytanie i migrację starszego zapisu?",
  ],
  [
    /współpr|co.?op|multiplayer|sieci|sync/i,
    "Sieć",
    "Czy stan jest spójny po ponownym dołączeniu drugiego gracza?",
  ],
  [
    /hud|menu|interfejs|\bui\b|tekst/i,
    "UI",
    "Czy interfejs działa na padzie i mieści tekst w 1280 × 800?",
  ],
  [
    /animac|dźwięk|feedback|efekt|atak|strzał|ruch/i,
    "Game Feel",
    "Czy animacja i dźwięk zgadzają się z momentem akcji oraz jej anulowaniem?",
  ],
  [
    /fps|render|optymal|wydajno|tick|proces/i,
    "Performance",
    "Czy porównano ten sam zapis i trasę przed zmianą i po niej?",
  ],
];
export function questions(t) {
  const text = [t.title, t.area, t.details].join(" ");
  return rules
    .filter(([re]) => re.test(text))
    .map(([, area, title]) => ({ area, title }));
}

const paths = (t) =>
  new Set(
    [
      ...(t.files || "").split(/[,;\n]/),
      ...((t.details + " " + t.title).match(
        /[\w.\-/\\]+\.(?:gdshader|gd|tscn|tres|cs|cpp|h|js|ts|rs)\b/gi,
      ) || []),
    ]
      .map((p) => p.trim().replaceAll("\\", "/").split("/").pop().toLowerCase())
      .filter(Boolean),
  );
export function conflictIndex(tasks) {
  const index = new Map();
  let order = 0;
  for (const x of tasks) {
    if (x.status !== "In Progress" || x.isolated) continue;
    for (const file of paths(x)) {
      if (!index.has(file)) index.set(file, []);
      index.get(file).push({ id: x.id, file, order: order++ });
    }
  }
  return (task) => {
    if (!index.size) return [];
    const matches = [];
    for (const file of paths(task))
      for (const hit of index.get(file) || [])
        if (hit.id !== task.id) matches.push(hit);
    return matches
      .sort((a, b) => a.order - b.order)
      .map((m) => "#" + m.id + " · " + m.file);
  };
}
export function conflicts(task, tasks) {
  return conflictIndex(tasks)(task);
}
