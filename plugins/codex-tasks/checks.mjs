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
export function conflicts(task, tasks) {
  const paths = (t) =>
    new Set(
      [
        ...(t.files || "").split(/[,;\n]/),
        ...((t.details + " " + t.title).match(
          /[\w.\-/\\]+\.(?:gdshader|gd|tscn|tres|cs|cpp|h|js|ts|rs)\b/gi,
        ) || []),
      ]
        .map((p) =>
          p.trim().replaceAll("\\", "/").split("/").pop().toLowerCase(),
        )
        .filter(Boolean),
    );
  const files = paths(task);
  return tasks
    .filter(
      (x) => x.id !== task.id && x.status === "In Progress" && !x.isolated,
    )
    .flatMap((x) =>
      [...paths(x)]
        .filter((f) => files.has(f))
        .map((f) => "#" + x.id + " · " + f),
    );
}
